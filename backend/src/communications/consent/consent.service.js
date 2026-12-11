import {
    assertConsentPurpose,
    normalizeConsentOwner,
} from './consent.policy.js';

import {
    findLatestRecipientConsent,
} from './consent.repository.js';

import {
    createAccountConsentMutationService,
} from './consent.mutation.service.js';

import {
    createPersistentFingerprintService,
} from '../security/fingerprint-key.service.js';

import {
    assertFingerprintSecret,
} from '../security/fingerprint-key.policy.js';

import {
    assertPlainRecord,
} from '../communications.policy.js';

import {
    withTransaction,
} from '../../database/transaction.js';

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

export function createCommunicationConsentService({
    secret,
}) {
    const validatedSecret =
        assertFingerprintSecret(secret);

    const fingerprints =
        createPersistentFingerprintService({
            secret: validatedSecret,
        });

    const mutations =
        createAccountConsentMutationService({
            secret: validatedSecret,
        });

    /**
     * Internal recipient-specific consent lookup.
     *
     * This operation does not establish account ownership
     * or authorize delivery.
     */
    async function resolveConsent(input, connection) {
        requireTransaction(connection);

        const owner = normalizeConsentOwner(
            input.owner,
        );

        const purpose = assertConsentPurpose(
            input.purpose,
        );

        const identity =
            await fingerprints.fingerprintVerifiedRecipient(
                {
                    channel: input.channel,
                    recipient: input.recipient,
                },
                connection,
            );

        return findLatestRecipientConsent(
            {
                owner,
                purpose,
                ...identity,
            },
            connection,
        );
    }

    /**
     * Authenticated inspection of an account's consent.
     *
     * Owns the transaction and does not expose the raw
     * recipient or fingerprint.
     */
    async function prepareAccountConsent(input, auth) {
        assertPlainRecord(input, [
            'channel',
            'purpose',
            'decision',
        ]);

        return withTransaction(
            async (connection) =>
                mutations.prepareAccountConsent(
                    input,
                    auth,
                    connection,
                ),
            {
                isolationLevel: 'READ COMMITTED',
            },
        );
    }

    /**
     * Authenticated own-account mutation.
     *
     * Transaction ownership, session revalidation,
     * suppression checks and audit insertion are delegated
     * to the authoritative mutation service.
     */
    async function recordAccountConsent(
        input,
        auth,
        auditContext,
    ) {
        return mutations.recordAccountConsent(
            input,
            auth,
            auditContext,
        );
    }

    async function withdrawAccountConsent(
        input,
        auth,
        auditContext,
    ) {
        return mutations.withdrawAccountConsent(
            input,
            auth,
            auditContext,
        );
    }

    /**
     * Renewed consent after recipient-level suppression
     * requires an independently authorized release flow.
     */
    async function renewSuppressedAccountConsent() {
        throw new Error(
            'Suppressed recipient renewal is not activated.',
        );
    }

    function getCapabilities() {
        return Object.freeze({
            consentLookup: true,
            persistentFingerprintVerification: true,
            authenticatedConsentInspection: true,
            administratorMutationImplemented: true,
            clientMutationImplemented: true,
            accountMutationDelegation: true,
            mandatoryTransactionalAudit: true,
            duplicateDecisionHandling: true,
            marketingWithdrawalSuppression: false,
            accountScopedWithdrawal: true,
            existingGlobalSuppressionsPreserved: true,
            crossAccountMutationEnabled: false,
            suppressedRecipientRenewalEnabled: false,
            newsletterMutationEnabled: false,
            publicMutationEnabled: false,
            httpActivationReady: false,
            fingerprintRotationReady: false,
            deliveryIntegrationReady: false,
        });
    }

    return Object.freeze({
        resolveConsent,
        prepareAccountConsent,
        recordAccountConsent,
        withdrawAccountConsent,
        renewSuppressedAccountConsent,
        getCapabilities,
    });
}
