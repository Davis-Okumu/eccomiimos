import {
    randomUUID,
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
    createNewsletterProtectionService,
} from '../newsletter/newsletter.protection.service.js';

import {
    assertNewsletterMutation,
} from '../newsletter/newsletter.policy.js';

import {
    normalizeCampaignPublicId,
    assertCampaignActivationAllowed,
} from './campaign.policy.js';

import {
    createCampaignPersistenceService,
} from './campaign.persistence.service.js';

import {
    createCampaignDispatchEligibilityService,
} from './campaign.dispatch-eligibility.service.js';

import {
    createCampaignAttemptService,
} from './campaign.attempt.service.js';

const TRANSACTION_OPTIONS = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

const LEASE_SECONDS = 120;
const MAXIMUM_RENDERED_BYTES = 131072;
const UNSUBSCRIBE_PLACEHOLDER = '{{unsubscribeUrl}}';

function normalizePublicOrigin(value) {
    if (typeof value !== 'string') {
        throw new TypeError(
            'Trusted public website origin required.',
        );
    }

    const url = new URL(value);

    if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        url.pathname !== '/'
    ) {
        throw new TypeError(
            'Invalid trusted public website origin.',
        );
    }

    return url.origin;
}

function buildUnsubscribeUrl(origin, token) {
    if (
        typeof token !== 'string' ||
        !/^[A-Za-z0-9_-]{43}$/.test(token) ||
        Buffer.from(token, 'base64url').length !== 32 ||
        Buffer.from(token, 'base64url')
            .toString('base64url') !== token
    ) {
        throw new Error(
            'Invalid campaign unsubscribe token.',
        );
    }

    const url = new URL(
        '/newsletter/unsubscribe',
        origin,
    );

    // Fragments avoid sending the token in the initial
    // HTTP request. The frontend must read this fragment
    // and submit it through the protected unsubscribe API.
    url.hash = new URLSearchParams({
        token,
    }).toString();

    return url.toString();
}

function renderCampaign(snapshot, unsubscribeUrl) {
    const subject = snapshot.subjectTemplate.trim();
    const template = snapshot.bodyTemplate;

    if (
        !subject ||
        subject.length > 255 ||
        /[\u0000-\u001f\u007f]/u.test(subject) ||
        /\{\{|\}\}/u.test(subject)
    ) {
        throw new Error(
            'Invalid campaign subject template.',
        );
    }

    if (
        typeof template !== 'string' ||
        !template.trim() ||
        template.includes('\u0000')
    ) {
        throw new Error(
            'Invalid campaign body template.',
        );
    }

    // Plain-text rendering only.
    // No arbitrary HTML or executable template expressions.
    const remainder = template
        .split(UNSUBSCRIBE_PLACEHOLDER)
        .join('');

    if (/\{\{|\}\}/u.test(remainder)) {
        throw new Error(
            'Unsupported campaign template variable.',
        );
    }

    let text = template
        .split(UNSUBSCRIBE_PLACEHOLDER)
        .join(unsubscribeUrl);

    if (!template.includes(UNSUBSCRIBE_PLACEHOLDER)) {
        text += '\n\nUnsubscribe: ' + unsubscribeUrl;
    }

    if (
        Buffer.byteLength(text, 'utf8') >
            MAXIMUM_RENDERED_BYTES
    ) {
        throw new Error(
            'Rendered campaign exceeds permitted size.',
        );
    }

    return Object.freeze({
        subject,
        text,
        contentType: 'text/plain',
    });
}

function normalizeLease(input) {
    assertPlainRecord(input, [
        'outboxPublicId',
        'leaseToken',
        'leaseVersion',
    ]);

    if (
        typeof input.leaseVersion !== 'string' ||
        !/^[1-9][0-9]{0,19}$/.test(
            input.leaseVersion,
        ) ||
        BigInt(input.leaseVersion) >
            18446744073709551615n
    ) {
        throw new TypeError(
            'Invalid campaign lease version.',
        );
    }

    return Object.freeze({
        outboxPublicId:
            normalizeCampaignPublicId(
                input.outboxPublicId,
            ),
        leaseToken:
            normalizeCampaignPublicId(
                input.leaseToken,
            ),
        leaseVersion: input.leaseVersion,
    });
}

export function createCampaignDispatchService({
    secret,
    encryptionKey,
    publicWebsiteOrigin,
}) {
    const origin = normalizePublicOrigin(
        publicWebsiteOrigin,
    );

    const fingerprints =
        createPersistentFingerprintService({
            secret,
        });

    const protection =
        createNewsletterProtectionService({
            encryptionKey,
        });

    const persistence =
        createCampaignPersistenceService({
            secret,
            encryptionKey,
        });

    const eligibility =
        createCampaignDispatchEligibilityService({
            secret,
            encryptionKey,
        });

    const attempts = createCampaignAttemptService({
        secret,
        encryptionKey,
    });

    async function claimNextDelivery() {
        assertCampaignActivationAllowed();

        return withTransaction(
            async (connection) => {
                await fingerprints.assertRegisteredKey(
                    connection,
                );

                const rows = await queryRows(
                    `
                    SELECT
                        o.public_id,
                        CAST(o.lease_version AS CHAR)
                            AS lease_version
                    FROM newsletter_delivery_outbox AS o
                    INNER JOIN communication_campaign_snapshots AS s
                        ON s.id = o.campaign_snapshot_id
                    INNER JOIN communication_campaigns AS c
                        ON c.id = s.campaign_id
                       AND c.template_id = s.template_id
                    INNER JOIN communication_campaign_enrollments AS e
                        ON e.outbox_id = o.id
                       AND e.subscriber_id = o.subscriber_id
                       AND e.campaign_snapshot_id =
                           o.campaign_snapshot_id
                       AND e.recipient_fingerprint =
                           o.recipient_fingerprint
                       AND e.fingerprint_version =
                           o.fingerprint_version
                    WHERE o.purpose = 'campaign'
                      AND o.status = 'pending'
                      AND o.attempt_count = 0
                      AND o.available_at <= UTC_TIMESTAMP(6)
                      AND o.expires_at > UTC_TIMESTAMP(6)
                      AND c.status IN (
                          'scheduled',
                          'processing'
                      )
                      AND c.scheduled_at <= UTC_TIMESTAMP(6)
                    ORDER BY o.available_at, o.id
                    LIMIT 1
                    FOR UPDATE SKIP LOCKED
                    `,
                    [],
                    connection,
                );

                if (rows.length === 0) {
                    return null;
                }

                const row = rows[0];
                const leaseToken = randomUUID();

                const nextVersion =
                    BigInt(row.lease_version) + 1n;

                if (
                    nextVersion >
                        18446744073709551615n
                ) {
                    throw new Error(
                        'Campaign lease version exhausted.',
                    );
                }

                const result = await executeMutation(
                    `
                    UPDATE newsletter_delivery_outbox
                    SET
                        status = 'leased',
                        lease_token = ?,
                        lease_version = ?,
                        lease_expires_at = LEAST(
                            expires_at,
                            TIMESTAMPADD(
                                SECOND,
                                ?,
                                UTC_TIMESTAMP(6)
                            )
                        )
                    WHERE public_id = ?
                      AND purpose = 'campaign'
                      AND status = 'pending'
                      AND attempt_count = 0
                      AND lease_version = ?
                      AND expires_at > UTC_TIMESTAMP(6)
                    `,
                    [
                        leaseToken,
                        nextVersion.toString(),
                        LEASE_SECONDS,
                        row.public_id,
                        row.lease_version,
                    ],
                    connection,
                );

                assertNewsletterMutation(result);

                return Object.freeze({
                    outboxPublicId: row.public_id,
                    leaseToken,
                    leaseVersion: nextVersion.toString(),
                    deliveryAuthorized: false,
                });
            },
            TRANSACTION_OPTIONS,
        );
    }

    async function inspectPreparedDelivery(input) {
        assertCampaignActivationAllowed();

        const lease = normalizeLease(input);

        return withTransaction(
            async (connection) => {
                const checked =
                    await eligibility.inspectLockedDelivery(
                        lease,
                        connection,
                    );

                if (checked?.eligible !== true) {
                    return Object.freeze({
                        prepared: false,
                        reason: checked?.reason ??
                            'recipient_ineligible',
                        deliveryAuthorized: false,
                    });
                }

                const rows = await queryRows(
                    `
                    SELECT
                        o.public_id,
                        o.encrypted_payload,
                        n.public_id AS subscriber_public_id,
                        c.public_id AS campaign_public_id,
                        s.public_id AS snapshot_public_id,
                        s.content_hash
                    FROM newsletter_delivery_outbox AS o
                    INNER JOIN newsletter_subscribers AS n
                        ON n.id = o.subscriber_id
                    INNER JOIN communication_campaign_snapshots AS s
                        ON s.id = o.campaign_snapshot_id
                    INNER JOIN communication_campaigns AS c
                        ON c.id = s.campaign_id
                    WHERE o.public_id = ?
                      AND o.purpose = 'campaign'
                      AND o.status = 'leased'
                      AND o.lease_token = ?
                      AND o.lease_version = ?
                      AND o.lease_expires_at > UTC_TIMESTAMP(6)
                      AND o.expires_at > UTC_TIMESTAMP(6)
                    LIMIT 1
                    FOR UPDATE
                    `,
                    [
                        lease.outboxPublicId,
                        lease.leaseToken,
                        lease.leaseVersion,
                    ],
                    connection,
                );

                if (rows.length !== 1) {
                    throw new Error(
                        'Campaign delivery lease unavailable.',
                    );
                }

                const row = rows[0];

                const payload = protection.open({
                    publicId: row.public_id,
                    subscriberPublicId:
                        row.subscriber_public_id,
                    purpose: 'campaign',
                }, row.encrypted_payload);

                const snapshot =
                    await persistence.loadProtectedCampaignSnapshot({
                        campaignPublicId:
                            row.campaign_public_id,
                        snapshotPublicId:
                            row.snapshot_public_id,
                        contentHash: row.content_hash,
                    }, connection);

                const unsubscribeUrl =
                    buildUnsubscribeUrl(
                        origin,
                        payload.unsubscribeToken,
                    );

                const rendered = renderCampaign(
                    snapshot,
                    unsubscribeUrl,
                );

                const attempt = await attempts.prepareAttempt(
                    lease,
                    connection,
                );

                if (attempt.prepared !== true) {
                    return Object.freeze({
                        prepared: false,
                        reason: attempt.reason,
                        deliveryAuthorized: false,
                    });
                }

                // Do not return plaintext recipient,
                // message content or unsubscribe token
                // from this inspection interface.
                return Object.freeze({
                    prepared: true,
                    publicId: row.public_id,
                    contentType: rendered.contentType,
                    subjectLength:
                        rendered.subject.length,
                    bodyBytes:
                        Buffer.byteLength(
                            rendered.text,
                            'utf8',
                        ),
                    unsubscribeLinkPrepared: true,
                    attemptPublicId:
                        attempt.attemptPublicId,
                    deliveryAuthorized: false,
                });
            },
            TRANSACTION_OPTIONS,
        );
    }

    async function recoverExpiredDeliveries({
        limit = 50,
    } = {}) {
        assertCampaignActivationAllowed();

        if (
            !Number.isSafeInteger(limit) ||
            limit < 1 ||
            limit > 100
        ) {
            throw new TypeError(
                'Invalid recovery batch size.',
            );
        }

        return withTransaction(
            async (connection) => {
                await fingerprints.assertRegisteredKey(
                    connection,
                );

                const rows = await queryRows(
                    `
                    SELECT
                        CAST(o.id AS CHAR) AS internal_id,
                        o.status,
                        o.attempt_count,
                        CAST(o.lease_version AS CHAR)
                            AS lease_version,
                        CASE
                            WHEN o.expires_at
                                <= UTC_TIMESTAMP(6)
                            THEN 1 ELSE 0
                        END AS is_expired,
                        c.status AS campaign_status
                    FROM newsletter_delivery_outbox AS o
                    INNER JOIN communication_campaign_snapshots AS s
                        ON s.id = o.campaign_snapshot_id
                    INNER JOIN communication_campaigns AS c
                        ON c.id = s.campaign_id
                    WHERE o.purpose = 'campaign'
                      AND (
                          (
                              o.status IN (
                                  'leased',
                                  'dispatching'
                              )
                              AND o.lease_expires_at
                                  <= UTC_TIMESTAMP(6)
                          )
                          OR (
                              o.status IN (
                                  'pending',
                                  'leased'
                              )
                              AND o.expires_at
                                  <= UTC_TIMESTAMP(6)
                          )
                      )
                    ORDER BY o.id
                    LIMIT ?
                    FOR UPDATE SKIP LOCKED
                    `,
                    [limit],
                    connection,
                );

                const counts = {
                    uncertain: 0,
                    expired: 0,
                    cancelled: 0,
                    released: 0,
                    review: 0,
                };

                for (const row of rows) {
                    const attempts = await queryRows(
                        `
                        SELECT
                            CAST(id AS CHAR) AS internal_id,
                            status
                        FROM newsletter_dispatch_attempts
                        WHERE outbox_id = ?
                        ORDER BY attempt_number DESC
                        LIMIT 1
                        FOR UPDATE
                        `,
                        [row.internal_id],
                        connection,
                    );

                    const attempt = attempts[0];

                    let nextStatus;
                    let countKey;

                    if (
                        row.status === 'dispatching' ||
                        attempt?.status === 'dispatching'
                    ) {
                        nextStatus = 'uncertain';
                        countKey = 'uncertain';

                        if (
                            attempt?.status === 'dispatching'
                        ) {
                            const updated =
                                await executeMutation(
                                    `
                                    UPDATE newsletter_dispatch_attempts
                                    SET
                                        status = 'uncertain',
                                        failure_code =
                                            'DISPATCH_LEASE_EXPIRED'
                                    WHERE id = ?
                                      AND status = 'dispatching'
                                    `,
                                    [attempt.internal_id],
                                    connection,
                                );

                            assertNewsletterMutation(updated);
                        }
                    } else if (
                        attempt &&
                        !['prepared', 'abandoned'].includes(
                            attempt.status,
                        )
                    ) {
                        counts.review += 1;
                        continue;
                    } else if (
                        row.campaign_status === 'cancelled'
                    ) {
                        nextStatus = 'cancelled';
                        countKey = 'cancelled';
                    } else if (
                        Number(row.is_expired) === 1
                    ) {
                        nextStatus = 'expired';
                        countKey = 'expired';
                    } else if (
                        row.status === 'leased' &&
                        Number(row.attempt_count) === 0 &&
                        !attempt &&
                        ['scheduled', 'processing'].includes(
                            row.campaign_status,
                        )
                    ) {
                        nextStatus = 'pending';
                        countKey = 'released';
                    } else {
                        // Prepared attempts are not
                        // automatically recycled under
                        // a different lease version.
                        nextStatus = 'uncertain';
                        countKey = 'uncertain';
                    }

                    if (
                        attempt?.status === 'prepared'
                    ) {
                        const abandoned =
                            await executeMutation(
                                `
                                UPDATE newsletter_dispatch_attempts
                                SET
                                    status = 'abandoned',
                                    failure_code =
                                        'PREPARED_LEASE_EXPIRED',
                                    resolved_at =
                                        UTC_TIMESTAMP(6)
                                WHERE id = ?
                                  AND status = 'prepared'
                                `,
                                [attempt.internal_id],
                                connection,
                            );

                        assertNewsletterMutation(abandoned);
                    }

                    const updated =
                        await executeMutation(
                            `
                            UPDATE newsletter_delivery_outbox
                            SET
                                status = ?,
                                lease_token = NULL,
                                lease_expires_at = NULL,
                                completed_at = CASE
                                    WHEN ? IN (
                                        'expired',
                                        'cancelled'
                                    )
                                    THEN UTC_TIMESTAMP(6)
                                    ELSE NULL
                                END
                            WHERE id = ?
                              AND status = ?
                              AND lease_version = ?
                            `,
                            [
                                nextStatus,
                                nextStatus,
                                row.internal_id,
                                row.status,
                                row.lease_version,
                            ],
                            connection,
                        );

                    assertNewsletterMutation(updated);

                    counts[countKey] += 1;
                }

                return Object.freeze({
                    inspectedCount: rows.length,
                    counts: Object.freeze(counts),
                    deliveryAuthorized: false,
                });
            },
            TRANSACTION_OPTIONS,
        );
    }

    async function beginDispatch() {
        // No provider dispatch may be started until
        // durable dispatch-attempt persistence and
        // provider outcome reconciliation are integrated.
        throw new Error(
            'Campaign dispatch authorization is locked.',
        );
    }

    return Object.freeze({
        claimNextDelivery,
        inspectPreparedDelivery,
        recoverExpiredDeliveries,
        beginDispatch,
    });
}

export function getCampaignDispatchCapabilities() {
    return Object.freeze({
        protectedCampaignLeasing: true,
        leaseVersionFencing: true,
        finalEligibilityInspection: true,
        authenticatedSnapshotRendering: true,
        plainTextRendering: true,
        unsubscribeUrlConstruction: true,
        rawTokenProjection: false,
        expiredLeaseRecovery: true,
        boundedRecoveryBatches: true,
        uncertainDispatchRecovery: true,
        persistentAudienceCursor: false,
        durableDispatchAttemptPersistence: true,
        atomicDispatchAuthorization: false,
        providerDispatchEnabled: false,
        deliveryAuthorized: false,
        runtimeVerified: false,
        activationReady: false,
    });
}