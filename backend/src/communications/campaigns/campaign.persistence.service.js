import {
    createCampaignLifecycleService,
} from './campaign.lifecycle.service.js';

import {
    randomUUID,
    randomBytes,
    createHash,
    createHmac,
    createCipheriv,
    createDecipheriv,
} from 'node:crypto';

import {
    queryRows,
    executeMutation,
} from '../../database/query.js';

import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    assertPlainRecord,
} from '../communications.policy.js';

import {
    createPersistentFingerprintService,
} from '../security/fingerprint-key.service.js';

import {
    createNewsletterEligibilityService,
} from '../newsletter/newsletter.eligibility.service.js';

import {
    createNewsletterProtectionService,
} from '../newsletter/newsletter.protection.service.js';

import {
    lockNewsletterSubscriberById,
    persistNewsletterToken,
} from '../newsletter/newsletter.repository.js';

import {
    createNewsletterToken,
} from '../newsletter/newsletter.token.service.js';

import {
    NEWSLETTER_TOKEN_PURPOSE,
} from '../newsletter/newsletter.constants.js';

import {
    normalizeNewsletterEmail,
    normalizeNewsletterSubscriberId,
    requireNewsletterTransaction,
    assertNewsletterMutation,
} from '../newsletter/newsletter.policy.js';

import {
    normalizeCampaignPublicId,
    normalizeCampaignAudience,
    assertCampaignActivationAllowed,
} from './campaign.policy.js';

import {
    lockCampaign,
} from './campaign.repository.js';

const TRANSACTION_OPTIONS = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

const MAXIMUM_SNAPSHOT_BYTES = 131072;
const CAMPAIGN_DELIVERY_LIFETIME_DAYS = 7;

function denied(reason) {
    return Object.freeze({
        enrolled: false,
        reason,
        deliveryAuthorized: false,
    });
}

function contentHash(value) {
    return createHash('sha256')
        .update(value)
        .digest('hex');
}

function createSnapshotProtection(encryptionKey) {
    if (
        !Buffer.isBuffer(encryptionKey) ||
        encryptionKey.length !== 32
    ) {
        throw new TypeError(
            'Campaign encryption key must contain 32 bytes.',
        );
    }

    const key = createHmac('sha256', encryptionKey)
        .update('eccomiimos:campaign:snapshot-key:v1')
        .digest();

    function associatedData(binding) {
        return Buffer.from(JSON.stringify([
            'eccomiimos:campaign:snapshot:v1',
            normalizeCampaignPublicId(binding.snapshotPublicId),
            normalizeCampaignPublicId(binding.campaignPublicId),
            normalizeCampaignPublicId(binding.templatePublicId),
        ]), 'utf8');
    }

    function seal(binding, content) {
        const plaintext = Buffer.from(
            JSON.stringify(content),
            'utf8',
        );

        try {
            if (
                plaintext.length === 0 ||
                plaintext.length > MAXIMUM_SNAPSHOT_BYTES
            ) {
                throw new Error(
                    'Campaign snapshot exceeds permitted size.',
                );
            }

            const iv = randomBytes(12);

            const cipher = createCipheriv(
                'aes-256-gcm',
                key,
                iv,
            );

            cipher.setAAD(associatedData(binding));

            const ciphertext = Buffer.concat([
                cipher.update(plaintext),
                cipher.final(),
            ]);

            return Object.freeze({
                hash: contentHash(plaintext),
                encryptedContent: JSON.stringify({
                    version: 1,
                    iv: iv.toString('base64url'),
                    tag: cipher.getAuthTag().toString('base64url'),
                    ciphertext: ciphertext.toString('base64url'),
                }),
            });
        } finally {
            plaintext.fill(0);
        }
    }

    function decode(value, expectedLength) {
        if (
            typeof value !== 'string' ||
            !/^[A-Za-z0-9_-]+$/.test(value)
        ) {
            throw new Error('Invalid snapshot envelope.');
        }

        const bytes = Buffer.from(value, 'base64url');

        if (
            bytes.toString('base64url') !== value ||
            (
                expectedLength !== undefined &&
                bytes.length !== expectedLength
            )
        ) {
            throw new Error('Invalid snapshot envelope.');
        }

        return bytes;
    }

    function open(binding, encryptedContent, expectedHash) {
        if (
            typeof encryptedContent !== 'string' ||
            encryptedContent.length > MAXIMUM_SNAPSHOT_BYTES * 2
        ) {
            throw new Error('Invalid campaign snapshot.');
        }

        const envelope = JSON.parse(encryptedContent);

        assertPlainRecord(envelope, [
            'version',
            'iv',
            'tag',
            'ciphertext',
        ]);

        if (envelope.version !== 1) {
            throw new Error('Unsupported snapshot version.');
        }

        const iv = decode(envelope.iv, 12);
        const tag = decode(envelope.tag, 16);
        const ciphertext = decode(envelope.ciphertext);

        if (
            ciphertext.length === 0 ||
            ciphertext.length > MAXIMUM_SNAPSHOT_BYTES
        ) {
            throw new Error('Invalid snapshot ciphertext.');
        }

        const decipher = createDecipheriv(
            'aes-256-gcm',
            key,
            iv,
        );

        decipher.setAAD(associatedData(binding));
        decipher.setAuthTag(tag);

        let first;
        let last;
        let plaintext;

        try {
            first = decipher.update(ciphertext);
            last = decipher.final();
            plaintext = Buffer.concat([first, last]);

            if (contentHash(plaintext) !== expectedHash) {
                throw new Error('Campaign snapshot integrity failed.');
            }

            return JSON.parse(plaintext.toString('utf8'));
        } finally {
            first?.fill(0);
            last?.fill(0);
            plaintext?.fill(0);
        }
    }

    return Object.freeze({ seal, open });
}

function validateAudience(value) {
    return normalizeCampaignAudience(
        typeof value === 'string'
            ? JSON.parse(value)
            : value,
    );
}

async function lockSnapshot(campaignId, connection) {
    const rows = await queryRows(
        `
        SELECT
            CAST(s.id AS CHAR) AS internal_id,
            s.public_id,
            CAST(s.template_id AS CHAR) AS template_id,
            s.content_hash,
            s.encrypted_content,
            t.public_id AS template_public_id
        FROM communication_campaign_snapshots AS s
        INNER JOIN communication_templates AS t
            ON t.id = s.template_id
        WHERE s.campaign_id = ?
        LIMIT 1
        FOR UPDATE
        `,
        [campaignId],
        connection,
    );

    return rows[0] ?? null;
}

export function createCampaignPersistenceService({
    secret,
    encryptionKey,
}) {
    const lifecycle = createCampaignLifecycleService({
        secret,
    });

    const fingerprints =
        createPersistentFingerprintService({ secret });

    const newsletter =
        createNewsletterEligibilityService({ secret });

    const recipientProtection =
        createNewsletterProtectionService({ encryptionKey });

    const snapshotProtection =
        createSnapshotProtection(encryptionKey);

    async function prepareCampaignSnapshot(
        input,
        connection,
    ) {
        assertCampaignActivationAllowed();
        requireNewsletterTransaction(connection);

        assertPlainRecord(input, [
            'campaignPublicId',
            'authorizedTemplatePublicId',
        ]);

        const campaign = await lockCampaign(
            normalizeCampaignPublicId(input.campaignPublicId),
            connection,
        );

        if (
            !campaign ||
            campaign.status !== 'draft' ||
            campaign.channel !== 'email' ||
            !campaign.template_id
        ) {
            throw new Error('Campaign snapshot cannot be prepared.');
        }

        validateAudience(campaign.audience_filters);

        const templatePublicId =
            normalizeCampaignPublicId(
                input.authorizedTemplatePublicId,
            );

        const templates = await queryRows(
            `
            SELECT
                public_id,
                code,
                channel,
                locale,
                subject_template,
                body_template
            FROM communication_templates
            WHERE id = ?
              AND public_id = ?
              AND channel = 'email'
              AND is_active = 1
            LIMIT 1
            FOR UPDATE
            `,
            [
                campaign.template_id,
                templatePublicId,
            ],
            connection,
        );

        if (templates.length !== 1) {
            throw new Error('Authorized template unavailable.');
        }

        const template = templates[0];

        if (
            typeof template.subject_template !== 'string' ||
            template.subject_template.trim().length === 0 ||
            typeof template.body_template !== 'string' ||
            template.body_template.trim().length === 0
        ) {
            throw new Error('Incomplete campaign template.');
        }

        const content = {
            version: 1,
            channel: 'email',
            templateCode: template.code,
            locale: template.locale,
            subjectTemplate: template.subject_template,
            bodyTemplate: template.body_template,
            audience: validateAudience(campaign.audience_filters),
        };

        const existing = await lockSnapshot(
            campaign.internal_id,
            connection,
        );

        if (existing) {
            if (
                existing.template_id !== campaign.template_id ||
                existing.template_public_id !== templatePublicId
            ) {
                throw new Error('Immutable campaign snapshot conflict.');
            }

            const original = snapshotProtection.open({
                snapshotPublicId: existing.public_id,
                campaignPublicId: campaign.public_id,
                templatePublicId,
            }, existing.encrypted_content, existing.content_hash);

            if (JSON.stringify(original) !== JSON.stringify(content)) {
                throw new Error('Campaign snapshot content conflict.');
            }

            return Object.freeze({
                prepared: true,
                publicId: existing.public_id,
                existing: true,
                deliveryAuthorized: false,
            });
        }

        const publicId = randomUUID();

        const protectedContent = snapshotProtection.seal({
            snapshotPublicId: publicId,
            campaignPublicId: campaign.public_id,
            templatePublicId,
        }, content);

        const result = await executeMutation(
            `
            INSERT INTO communication_campaign_snapshots (
                public_id,
                campaign_id,
                template_id,
                content_hash,
                encrypted_content
            )
            VALUES (?, ?, ?, ?, ?)
            `,
            [
                publicId,
                campaign.internal_id,
                campaign.template_id,
                protectedContent.hash,
                protectedContent.encryptedContent,
            ],
            connection,
        );

        assertNewsletterMutation(result);

        return Object.freeze({
            prepared: true,
            publicId,
            existing: false,
            deliveryAuthorized: false,
        });
    }

    async function enrollCandidate(input, connection) {
        assertCampaignActivationAllowed();
        requireNewsletterTransaction(connection);

        assertPlainRecord(input, [
            'campaignPublicId',
            'subscriberId',
        ]);

        const campaignPublicId =
            normalizeCampaignPublicId(input.campaignPublicId);

        const subscriberId =
            normalizeNewsletterSubscriberId(input.subscriberId);

        const identities = await queryRows(
            `
            SELECT email
            FROM newsletter_subscribers
            WHERE id = ?
            LIMIT 1
            `,
            [subscriberId],
            connection,
        );

        if (identities.length !== 1) {
            return denied('subscriber_unavailable');
        }

        const email =
            normalizeNewsletterEmail(identities[0].email);

        // Global fingerprint lock must precede campaign
        // and subscriber row locks.
        const identity =
            await fingerprints.fingerprintVerifiedRecipient({
                channel: 'email',
                recipient: email,
            }, connection);

        if (
            typeof identity.fingerprint !== 'string' ||
            !/^[a-f0-9]{64}$/.test(identity.fingerprint) ||
            identity.fingerprintVersion !== 1
        ) {
            throw new Error('Recipient fingerprint unavailable.');
        }

        const campaign = await lockCampaign(
            campaignPublicId,
            connection,
        );

        if (
            !campaign ||
            campaign.channel !== 'email' ||
            !['scheduled', 'processing'].includes(campaign.status)
        ) {
            return denied('campaign_unavailable');
        }

        validateAudience(campaign.audience_filters);

        const subscriber = await lockNewsletterSubscriberById(
            subscriberId,
            connection,
        );

        if (
            !subscriber ||
            subscriber.email !== email ||
            subscriber.status !== 'confirmed' ||
            subscriber.unsubscribed_at !== null
        ) {
            return denied('subscriber_ineligible');
        }

        const eligibility =
            await newsletter.verifyRecipientEligibility({
                email,
                operation: 'campaign',
            }, connection);

        if (eligibility?.allowed !== true) {
            return denied('recipient_ineligible');
        }

        const consent = await queryRows(
            `
            SELECT decision
            FROM communication_recipient_consents
            WHERE channel = 'email'
              AND purpose = 'newsletter'
              AND recipient_fingerprint = ?
              AND fingerprint_version = ?
            ORDER BY occurred_at DESC, id DESC
            LIMIT 1
            `,
            [
                identity.fingerprint,
                identity.fingerprintVersion,
            ],
            connection,
        );

        // Never override a newer explicit withdrawal.
        if (consent[0]?.decision === 'opted_out') {
            return denied('recipient_consent_withdrawn');
        }

        const snapshot = await lockSnapshot(
            campaign.internal_id,
            connection,
        );

        if (
            !snapshot ||
            snapshot.template_id !== campaign.template_id
        ) {
            return denied('campaign_snapshot_unavailable');
        }

        const snapshotContent = snapshotProtection.open({
            snapshotPublicId: snapshot.public_id,
            campaignPublicId: campaign.public_id,
            templatePublicId: snapshot.template_public_id,
        }, snapshot.encrypted_content, snapshot.content_hash);

        validateAudience(snapshotContent.audience);

        const legacy = await queryRows(
            `
            SELECT public_id
            FROM campaign_recipients
            WHERE campaign_id = ?
              AND (
                  subscriber_id = ?
                  OR recipient = ?
              )
            LIMIT 1
            FOR UPDATE
            `,
            [
                campaign.internal_id,
                subscriberId,
                email,
            ],
            connection,
        );

        if (legacy.length > 0) {
            return denied('legacy_recipient_exists');
        }

        const existing = await queryRows(
            `
            SELECT public_id
            FROM communication_campaign_enrollments
            WHERE campaign_snapshot_id = ?
              AND (
                  subscriber_id = ?
                  OR (
                      recipient_fingerprint = ?
                      AND fingerprint_version = ?
                  )
              )
            LIMIT 1
            FOR UPDATE
            `,
            [
                snapshot.internal_id,
                subscriberId,
                identity.fingerprint,
                identity.fingerprintVersion,
            ],
            connection,
        );

        if (existing.length > 0) {
            return denied('recipient_already_enrolled');
        }

        // Token creation and campaign enrollment share
        // the same database transaction.
        const unsubscribeToken = createNewsletterToken(
            NEWSLETTER_TOKEN_PURPOSE.UNSUBSCRIBE,
        );

        const storedToken = await persistNewsletterToken({
            subscriberId,
            purpose: unsubscribeToken.purpose,
            tokenHash: unsubscribeToken.tokenHash,
        }, connection);

        if (storedToken?.created !== true) {
            throw new Error(
                'Campaign unsubscribe token persistence failed.',
            );
        }

        const outboxPublicId = randomUUID();

        const encryptedPayload = recipientProtection.seal({
            publicId: outboxPublicId,
            subscriberPublicId: subscriber.public_id,
            purpose: 'campaign',
        }, {
            version: 1,
            recipient: email,
            purpose: 'campaign',
            campaignPublicId: campaign.public_id,
            snapshotPublicId: snapshot.public_id,
            contentHash: snapshot.content_hash,
            unsubscribeToken: unsubscribeToken.rawToken,
        });

        const outbox = await executeMutation(
            `
            INSERT INTO newsletter_delivery_outbox (
                public_id,
                subscriber_id,
                campaign_snapshot_id,
                token_hash,
                recipient_fingerprint,
                fingerprint_version,
                purpose,
                encrypted_payload,
                status,
                available_at,
                expires_at
            )
            SELECT
                ?,
                s.id,
                ?,
                NULL,
                ?,
                ?,
                'campaign',
                ?,
                'pending',
                GREATEST(
                    c.scheduled_at,
                    UTC_TIMESTAMP(6)
                ),
                DATE_ADD(
                    c.scheduled_at,
                    INTERVAL 7 DAY
                )
            FROM newsletter_subscribers AS s
            INNER JOIN communication_campaigns AS c
                ON c.id = ?
            WHERE s.id = ?
              AND s.status = 'confirmed'
              AND s.consented_at IS NOT NULL
              AND s.confirmed_at IS NOT NULL
              AND s.unsubscribed_at IS NULL
              AND c.status IN ('scheduled', 'processing')
              AND c.scheduled_at IS NOT NULL
              AND DATE_ADD(
                  c.scheduled_at,
                  INTERVAL 7 DAY
              ) > UTC_TIMESTAMP(6)
            `,
            [
                outboxPublicId,
                snapshot.internal_id,
                identity.fingerprint,
                identity.fingerprintVersion,
                encryptedPayload,
                campaign.internal_id,
                subscriberId,
            ],
            connection,
        );

        assertNewsletterMutation(outbox);

        const enrollmentPublicId = randomUUID();

        const enrollment = await executeMutation(
            `
            INSERT INTO communication_campaign_enrollments (
                public_id,
                campaign_snapshot_id,
                subscriber_id,
                outbox_id,
                recipient_fingerprint,
                fingerprint_version
            )
            SELECT
                ?,
                o.campaign_snapshot_id,
                o.subscriber_id,
                o.id,
                o.recipient_fingerprint,
                o.fingerprint_version
            FROM newsletter_delivery_outbox AS o
            WHERE o.public_id = ?
              AND o.campaign_snapshot_id = ?
              AND o.subscriber_id = ?
              AND o.purpose = 'campaign'
              AND o.status = 'pending'
            `,
            [
                enrollmentPublicId,
                outboxPublicId,
                snapshot.internal_id,
                subscriberId,
            ],
            connection,
        );

        assertNewsletterMutation(enrollment);

        return Object.freeze({
            enrolled: true,
            publicId: enrollmentPublicId,
            outboxPublicId,
            deliveryAuthorized: false,
        });
    }

    async function enrollCampaignRecipient(input) {
        assertCampaignActivationAllowed();

        return withTransaction(
            (connection) =>
                enrollCandidate(input, connection),
            TRANSACTION_OPTIONS,
        );
    }

    async function getProtectedCampaignStatistics(
        publicId,
        connection,
    ) {
        assertCampaignActivationAllowed();
        requireNewsletterTransaction(connection);

        const campaign = await lockCampaign(
            normalizeCampaignPublicId(publicId),
            connection,
        );

        if (!campaign) {
            return null;
        }

        const rows = await queryRows(
            `
            SELECT
                o.status,
                CAST(COUNT(*) AS CHAR) AS recipient_count
            FROM communication_campaign_snapshots AS s
            INNER JOIN communication_campaign_enrollments AS e
                ON e.campaign_snapshot_id = s.id
            INNER JOIN newsletter_delivery_outbox AS o
                ON o.id = e.outbox_id
               AND o.subscriber_id = e.subscriber_id
               AND o.campaign_snapshot_id = e.campaign_snapshot_id
               AND o.recipient_fingerprint = e.recipient_fingerprint
               AND o.fingerprint_version = e.fingerprint_version
               AND o.purpose = 'campaign'
            WHERE s.campaign_id = ?
            GROUP BY o.status
            `,
            [campaign.internal_id],
            connection,
        );

        return Object.freeze({
            publicId: campaign.public_id,
            status: campaign.status,
            recipients: Object.freeze(
                rows.map((row) => Object.freeze({
                    status: row.status,
                    count: row.recipient_count,
                })),
            ),
            deliveryAuthorized: false,
        });
    }

    async function cancelProtectedCampaignDeliveries(
        publicId,
        connection,
    ) {
        assertCampaignActivationAllowed();
        requireNewsletterTransaction(connection);

        const campaign = await lockCampaign(
            normalizeCampaignPublicId(publicId),
            connection,
        );

        if (!campaign || campaign.status !== 'cancelled') {
            throw new Error(
                'Cancelled campaign required.',
            );
        }

        const activeDispatches = await queryRows(
            `
            SELECT o.public_id
            FROM newsletter_delivery_outbox AS o
            INNER JOIN communication_campaign_snapshots AS s
                ON s.id = o.campaign_snapshot_id
            WHERE s.campaign_id = ?
              AND o.purpose = 'campaign'
              AND o.status = 'dispatching'
            LIMIT 1
            FOR UPDATE
            `,
            [campaign.internal_id],
            connection,
        );

        if (activeDispatches.length > 0) {
            throw new Error(
                'Campaign has an unresolved active dispatch.',
            );
        }

        const result = await executeMutation(
            `
            UPDATE newsletter_delivery_outbox AS o
            INNER JOIN communication_campaign_snapshots AS s
                ON s.id = o.campaign_snapshot_id
            SET
                o.status = 'cancelled',
                o.lease_token = NULL,
                o.lease_expires_at = NULL,
                o.completed_at = UTC_TIMESTAMP(6)
            WHERE s.campaign_id = ?
              AND o.purpose = 'campaign'
              AND o.status IN ('pending', 'leased')
            `,
            [campaign.internal_id],
            connection,
        );

        if (
            !Number.isSafeInteger(result.affectedRows) ||
            result.affectedRows < 0
        ) {
            throw new Error(
                'Invalid campaign cancellation result.',
            );
        }

        const progressCancellation =
            await lifecycle.cancelAudienceProgress(
                publicId,
                connection,
            );

        if (progressCancellation.cancelled !== true) {
            throw new Error(
                'Campaign audience cancellation failed.',
            );
        }

        return Object.freeze({
            cancelled: true,
            affectedCount: result.affectedRows,
            deliveryAuthorized: false,
        });
    }

    async function loadProtectedCampaignSnapshot(
        input,
        connection,
    ) {
        assertCampaignActivationAllowed();
        requireNewsletterTransaction(connection);

        assertPlainRecord(input, [
            'campaignPublicId',
            'snapshotPublicId',
            'contentHash',
        ]);

        const campaign = await lockCampaign(
            normalizeCampaignPublicId(
                input.campaignPublicId,
            ),
            connection,
        );

        if (
            !campaign ||
            campaign.channel !== 'email' ||
            !['scheduled', 'processing'].includes(
                campaign.status,
            )
        ) {
            throw new Error(
                'Campaign snapshot unavailable.',
            );
        }

        const snapshot = await lockSnapshot(
            campaign.internal_id,
            connection,
        );

        if (
            !snapshot ||
            snapshot.public_id !==
                normalizeCampaignPublicId(
                    input.snapshotPublicId,
                ) ||
            snapshot.template_id !== campaign.template_id ||
            snapshot.content_hash !== input.contentHash
        ) {
            throw new Error(
                'Campaign snapshot binding mismatch.',
            );
        }

        const content = snapshotProtection.open({
            snapshotPublicId: snapshot.public_id,
            campaignPublicId: campaign.public_id,
            templatePublicId: snapshot.template_public_id,
        }, snapshot.encrypted_content, snapshot.content_hash);

        assertPlainRecord(content, [
            'version',
            'channel',
            'templateCode',
            'locale',
            'subjectTemplate',
            'bodyTemplate',
            'audience',
        ]);

        if (
            content.version !== 1 ||
            content.channel !== 'email' ||
            typeof content.subjectTemplate !== 'string' ||
            typeof content.bodyTemplate !== 'string'
        ) {
            throw new Error(
                'Invalid authenticated campaign snapshot.',
            );
        }

        const audience = validateAudience(
            content.audience,
        );

        const currentAudience = validateAudience(
            campaign.audience_filters,
        );

        if (
            JSON.stringify(audience) !==
                JSON.stringify(currentAudience)
        ) {
            throw new Error(
                'Campaign audience snapshot mismatch.',
            );
        }

        return Object.freeze({
            subjectTemplate: content.subjectTemplate,
            bodyTemplate: content.bodyTemplate,
            locale: content.locale,
            templateCode: content.templateCode,
        });
    }

    return Object.freeze({
        prepareCampaignSnapshot,
        enrollCampaignRecipient,
        getProtectedCampaignStatistics,
        cancelProtectedCampaignDeliveries,
        loadProtectedCampaignSnapshot,
    });
}

export function getCampaignPersistenceCapabilities() {
    return Object.freeze({
        immutableSnapshotPersistence: true,
        authenticatedSnapshotEncryption: true,
        transactionalRecipientEnrollment: true,
        protectedRecipientPayload: true,
        campaignUnsubscribeTokenPrepared: true,
        authenticatedSnapshotLoading: true,
        persistentFingerprintRequired: true,
        subscriptionConsentRevalidation: true,
        suppressionRevalidation: true,
        legacyRecipientConflictDetection: true,
        protectedStatisticsPrepared: true,
        deliveryLifetimeDays:
            CAMPAIGN_DELIVERY_LIFETIME_DAYS,
        schedulingCoordinatorIntegrated: true,
        audienceCoordinatorIntegrated: false,
        finalDispatchAuthorization: false,
        automaticDelivery: false,
        runtimeVerified: false,
        activationReady: false,
    });
}