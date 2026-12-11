import {
    randomUUID,
} from 'node:crypto';

import {
    queryRows,
    executeMutation,
} from '../../database/query.js';

import {
    createPersistentFingerprintService,
} from '../security/fingerprint-key.service.js';

import {
    requireNewsletterTransaction,
    assertNewsletterMutation,
} from '../newsletter/newsletter.policy.js';

import {
    normalizeCampaignPublicId,
    assertCampaignActivationAllowed,
} from './campaign.policy.js';

import {
    createCampaignDispatchEligibilityService,
} from './campaign.dispatch-eligibility.service.js';

export function createCampaignAttemptService({
    secret,
    encryptionKey,
}) {
    const fingerprints =
        createPersistentFingerprintService({ secret });

    const eligibility =
        createCampaignDispatchEligibilityService({
            secret,
            encryptionKey,
        });

    async function prepareAttempt(
        lease,
        connection,
    ) {
        assertCampaignActivationAllowed();
        requireNewsletterTransaction(connection);

        await fingerprints.assertRegisteredKey(
            connection,
        );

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

        const publicId =
            normalizeCampaignPublicId(
                lease.outboxPublicId,
            );

        const rows = await queryRows(
            `
            SELECT
                CAST(id AS CHAR) AS internal_id,
                attempt_count,
                CAST(lease_version AS CHAR)
                    AS lease_version
            FROM newsletter_delivery_outbox
            WHERE public_id = ?
              AND purpose = 'campaign'
              AND status = 'leased'
              AND lease_token = ?
              AND lease_version = ?
              AND lease_expires_at > UTC_TIMESTAMP(6)
              AND expires_at > UTC_TIMESTAMP(6)
              AND attempt_count = 0
            LIMIT 1
            FOR UPDATE
            `,
            [
                publicId,
                lease.leaseToken,
                lease.leaseVersion,
            ],
            connection,
        );

        if (rows.length !== 1) {
            return Object.freeze({
                prepared: false,
                reason: 'lease_unavailable',
                deliveryAuthorized: false,
            });
        }

        const row = rows[0];

        const existing = await queryRows(
            `
            SELECT
                public_id,
                status,
                CAST(lease_version AS CHAR)
                    AS lease_version
            FROM newsletter_dispatch_attempts
            WHERE outbox_id = ?
              AND attempt_number = 1
            LIMIT 1
            FOR UPDATE
            `,
            [row.internal_id],
            connection,
        );

        if (existing.length === 1) {
            const attempt = existing[0];

            if (
                attempt.status !== 'prepared' ||
                attempt.lease_version !==
                    row.lease_version
            ) {
                return Object.freeze({
                    prepared: false,
                    reason: 'existing_attempt_requires_review',
                    deliveryAuthorized: false,
                });
            }

            return Object.freeze({
                prepared: true,
                existing: true,
                attemptPublicId: attempt.public_id,
                deliveryAuthorized: false,
            });
        }

        const attemptPublicId = randomUUID();

        const result = await executeMutation(
            `
            INSERT INTO newsletter_dispatch_attempts (
                public_id,
                outbox_id,
                attempt_number,
                lease_version,
                idempotency_key,
                status
            )
            VALUES (?, ?, 1, ?, ?, 'prepared')
            `,
            [
                attemptPublicId,
                row.internal_id,
                row.lease_version,
                randomUUID(),
            ],
            connection,
        );

        assertNewsletterMutation(result);

        return Object.freeze({
            prepared: true,
            existing: false,
            attemptPublicId,
            deliveryAuthorized: false,
        });
    }

    async function authorizeDispatch() {
        // A prepared attempt is not permission to send.
        //
        // Trusted provider binding, authenticated
        // outcome evidence and reconciliation must
        // be integrated before this gate can open.
        throw new Error(
            'Campaign provider dispatch remains locked.',
        );
    }

    return Object.freeze({
        prepareAttempt,
        authorizeDispatch,
    });
}

export function getCampaignAttemptCapabilities() {
    return Object.freeze({
        durableDispatchAttemptPersistence: true,
        uniqueAttemptIdentity: true,
        persistentIdempotencyKey: true,
        leaseVersionBinding: true,
        preparedAttemptDeduplication: true,
        providerOutcomeReconciliation: false,
        atomicDispatchAuthorization: false,
        providerDispatchEnabled: false,
        deliveryAuthorized: false,
        runtimeVerified: false,
        activationReady: false,
    });
}