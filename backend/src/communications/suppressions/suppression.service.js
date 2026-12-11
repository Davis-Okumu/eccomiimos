import {
    createPersistentFingerprintService,
} from '../security/fingerprint-key.service.js';

import {
    assertFingerprintSecret,
} from '../security/fingerprint-key.policy.js';

import {
    listActiveRecipientSuppressions,
} from './suppression.repository.js';

import {
    SUPPRESSION_SCOPE,
} from './suppression.policy.js';

import {
    assertCommunicationPurpose,
} from '../preferences/preference.policy.js';

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.commit !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'A transaction connection is required.',
        );
    }
}

function validateSuppressionRows(rows) {
    if (!Array.isArray(rows)) {
        throw new Error(
            'Invalid recipient suppression result.',
        );
    }

    for (const row of rows) {
        if (
            !row ||
            !Object.values(SUPPRESSION_SCOPE).includes(
                row.scope,
            ) ||
            typeof row.reason !== 'string' ||
            row.reason.length === 0
        ) {
            throw new Error(
                'Invalid stored recipient suppression.',
            );
        }
    }

    return rows;
}

export function createCommunicationSuppressionService({
    secret,
}) {
    const fingerprints =
        createPersistentFingerprintService({
            secret: assertFingerprintSecret(secret),
        });

    /**
     * Internal suppression lookup.
     *
     * Requires the registered persistent fingerprint key.
     * Missing or mismatched key identity must fail closed.
     */
    async function resolveSuppressions(input, connection) {
        requireTransaction(connection);

        const identity =
            await fingerprints.fingerprintVerifiedRecipient(
                {
                    channel: input.channel,
                    recipient: input.recipient,
                },
                connection,
            );

        const rows =
            await listActiveRecipientSuppressions(
                identity,
                connection,
            );

        return validateSuppressionRows(rows);
    }

    async function isRecipientSuppressed(
        input,
        connection,
    ) {
        const purpose = assertCommunicationPurpose(
            input.purpose,
        );

        const rows = await resolveSuppressions(
            input,
            connection,
        );

        const marketing =
            purpose === 'marketing' ||
            purpose === 'newsletter';

        return rows.some((row) => (
            row.scope === SUPPRESSION_SCOPE.ALL ||
            (
                marketing &&
                row.scope === SUPPRESSION_SCOPE.MARKETING
            )
        ));
    }

    /**
     * Safe internal summary without exposing recipient
     * identity or fingerprint values.
     */
    async function inspectSuppressionState(
        input,
        connection,
    ) {
        const purpose = assertCommunicationPurpose(
            input.purpose,
        );

        const rows = await resolveSuppressions(
            input,
            connection,
        );

        const marketing =
            purpose === 'marketing' ||
            purpose === 'newsletter';

        const allBlocked = rows.some(
            (row) =>
                row.scope === SUPPRESSION_SCOPE.ALL,
        );

        const marketingBlocked = rows.some(
            (row) =>
                row.scope === SUPPRESSION_SCOPE.MARKETING,
        );

        const blocked =
            allBlocked ||
            (marketing && marketingBlocked);

        return Object.freeze({
            purpose,
            blocked,
            allBlocked,
            marketingBlocked,
            activeSuppressionCount: rows.length,
            releaseAllowed: false,
        });
    }

    /**
     * Generic suppression writes are prohibited until
     * administrator and provider authorization contracts
     * are implemented.
     *
     * Account withdrawal writes remain the responsibility
     * of the authenticated consent mutation service.
     */
    async function suppressRecipient() {
        throw new Error(
            'Generic suppression mutation is disabled.',
        );
    }

    /**
     * A recipient-level suppression must never be removed
     * merely because an account submits a new opt-in.
     */
    async function releaseRecipientSuppression() {
        throw new Error(
            'Suppression release is disabled.',
        );
    }

    function getCapabilities() {
        return Object.freeze({
            suppressionLookup: true,
            persistentFingerprintVerification: true,
            suppressionStateInspection: true,
            accountWithdrawalIntegration: false,
            accountConsentIndependent: true,
            recipientWideRestrictionsPreserved: true,
            administratorMutationEnabled: false,
            recipientMutationEnabled: false,
            providerEventMutationEnabled: false,
            suppressionReleaseEnabled: false,
            automaticSuppressionRelease: false,
            fingerprintRotationReady: false,
            deliveryEnabled: false,
        });
    }

    return Object.freeze({
        resolveSuppressions,
        isRecipientSuppressed,
        inspectSuppressionState,
        suppressRecipient,
        releaseRecipientSuppression,
        getCapabilities,
    });
}
