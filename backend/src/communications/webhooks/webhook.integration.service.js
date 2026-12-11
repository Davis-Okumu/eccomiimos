import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    assertWebhookActivationAllowed,
    normalizeWebhookAccount,
} from './webhook.policy.js';

import {
    lockWebhookLease,
} from './webhook.repository.js';

import {
    completeWebhookLease,
    scheduleWebhookRetry,
} from './webhook.completion.repository.js';

import {
    lockWebhookDispatch,
    classifyLockedWebhookOutcome,
    reconcileLockedWebhookOutcome,
} from './webhook.reconciliation.repository.js';

export function createWebhookIntegrationService({
    resolveTrustedAccount,
    verifyPersistentFingerprintKey,
}) {
    if (
        typeof resolveTrustedAccount !== 'function' ||
        typeof verifyPersistentFingerprintKey !== 'function'
    ) {
        throw new TypeError(
            'Trusted webhook integration dependencies required.',
        );
    }

    async function processClaimedEvent(lease) {
        assertWebhookActivationAllowed();

        return withTransaction(
            async (connection) => {
                const event = await lockWebhookLease(
                    lease,
                    connection,
                );

                if (!event) {
                    throw new Error('Webhook lease unavailable.');
                }

                // Account configuration must come from the
                // trusted provider registry, not the webhook body.
                const account = normalizeWebhookAccount(
                    await resolveTrustedAccount({
                        provider: event.provider,
                        providerAccountKey:
                            event.provider_account_key,
                    }),
                );

                if (
                    account.provider !== event.provider ||
                    account.providerAccountKey !==
                        event.provider_account_key
                ) {
                    throw new Error(
                        'Webhook provider account conflict.',
                    );
                }

                const keyVerified =
                    await verifyPersistentFingerprintKey(
                        connection,
                    );

                if (keyVerified !== true) {
                    throw new Error(
                        'Webhook fingerprint identity unavailable.',
                    );
                }

                if (event.provider_message_id === null) {
                    return completeWebhookLease({
                        lease,
                        status: 'quarantined',
                        dispatchRecordId: null,
                        failureCode: 'INVALID_EVENT',
                    }, connection);
                }

                const association = await lockWebhookDispatch({
                    account,
                    providerMessageId:
                        event.provider_message_id,
                }, connection);

                if (!association) {
                    return scheduleWebhookRetry({
                        lease,
                        failureCode: 'DISPATCH_NOT_FOUND',
                    }, connection);
                }

                const decision = classifyLockedWebhookOutcome(
                    event.event_type,
                    association,
                );

                if (decision.action === 'ignore') {
                    return completeWebhookLease({
                        lease,
                        status: 'ignored',
                        dispatchRecordId:
                            association.dispatchRecordId,
                        failureCode: null,
                    }, connection);
                }

                if (decision.action === 'quarantine') {
                    return completeWebhookLease({
                        lease,
                        status: 'quarantined',
                        dispatchRecordId:
                            association.dispatchRecordId,
                        failureCode: decision.reason,
                    }, connection);
                }

                if (decision.action !== 'reconcile') {
                    throw new Error(
                        'Unsupported webhook processing decision.',
                    );
                }

                const result =
                    await reconcileLockedWebhookOutcome({
                        account,
                        providerMessageId:
                            event.provider_message_id,
                        eventType: event.event_type,
                    }, connection);

                // Delivery changes and inbox completion belong
                // to the same database transaction.
                return completeWebhookLease({
                    lease,
                    status: 'processed',
                    dispatchRecordId:
                        result.dispatchRecordId,
                    failureCode: null,
                }, connection);
            },
            {
                isolationLevel:
                    TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
            },
        );
    }

    return Object.freeze({
        processClaimedEvent,
    });
}

export function getWebhookIntegrationCapabilities() {
    return Object.freeze({
        transactionalCompletionPrepared: true,
        leaseFencingPrepared: true,
        boundedAssociationRetryPrepared: true,
        trustedAccountResolutionRequired: true,
        persistentFingerprintVerificationRequired: true,
        concreteFingerprintRegistryImplemented: false,
        protectedMessageAllowlist: true,
        dispatchAssociationLockingPrepared: true,
        acceptedOutcomeReconciliationPrepared: true,
        deliveredOutcomeReconciliationPrepared: true,
        duplicateOutcomeProtection: true,
        olderAcceptanceProtection: true,
        complaintQuarantine: true,
        hardBounceQuarantine: true,
        suppressionMutationImplemented: false,
        automaticResend: false,
        concreteProviderAuthenticationImplemented: false,
        runtimeVerified: false,
        activationReady: false,
    });
}
