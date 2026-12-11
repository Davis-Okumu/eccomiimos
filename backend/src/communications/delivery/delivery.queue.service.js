import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    assertDeliveryPublicId,
    lockProtectedQueueMessage,
    findDeliveryJobForMessage,
    insertProtectedDeliveryJob,
} from './delivery.repository.js';

import {
    assertDeliveryActivationAllowed,
} from './delivery.policy.js';

export async function inspectProtectedQueueCandidate(
    messagePublicId,
) {
    assertDeliveryPublicId(messagePublicId);

    return withTransaction(
        async (connection) => {
            const message =
                await lockProtectedQueueMessage(
                    messagePublicId,
                    connection,
                );

            if (!message) {
                return Object.freeze({
                    found: false,
                    queueAllowed: false,
                    reason: 'MESSAGE_UNAVAILABLE',
                });
            }

            const existing =
                await findDeliveryJobForMessage(
                    message.internal_id,
                    connection,
                );

            return Object.freeze({
                found: true,
                channel: message.channel,
                alreadyQueued: existing !== null,
                queueAllowed: false,
                reason: 'DELIVERY_ACTIVATION_DISABLED',
            });
        },
        {
            isolationLevel:
                TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
        },
    );
}

/**
 * Queue mutation remains disabled until trusted domain
 * authorization and delivery eligibility are integrated.
 */
export async function enqueueProtectedMessage(
    messagePublicId,
) {
    assertDeliveryActivationAllowed();

    assertDeliveryPublicId(messagePublicId);

    return withTransaction(
        async (connection) => {
            const message =
                await lockProtectedQueueMessage(
                    messagePublicId,
                    connection,
                );

            if (!message) {
                throw new Error(
                    'Protected message unavailable.',
                );
            }

            const existing =
                await findDeliveryJobForMessage(
                    message.internal_id,
                    connection,
                );

            if (existing) {
                return Object.freeze({
                    publicId: existing.public_id,
                    status: existing.status,
                    created: false,
                });
            }

            const created =
                await insertProtectedDeliveryJob(
                    message,
                    connection,
                );

            return Object.freeze({
                ...created,
                created: true,
            });
        },
        {
            isolationLevel:
                TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
        },
    );
}

export function getDeliveryQueueCapabilities() {
    return Object.freeze({
        protectedCandidateInspection: true,
        duplicateAssociationInspection: true,
        queueMutationPrepared: true,
        domainAuthorizationIntegrated: false,
        eligibilityIntegrated: false,
        queueActivationReady: false,
        runtimeVerified: false,
    });
}
