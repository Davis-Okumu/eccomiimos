import {
    JOB_TYPE,
} from '../job.constants.js';

import {
    inspectExpiredDeliveryLeases,
} from '../../communications/delivery/delivery.recovery.service.js';

const DEFAULT_BATCH_SIZE = 20;
const MAXIMUM_BATCH_SIZE = 100;

const INSPECTION_ACTIVATION = Object.freeze({
    enabled: false,
    recoveryMutationEnabled: false,
    providerRequestsEnabled: false,
});

function validatePayload(payload) {
    if (
        !payload ||
        typeof payload !== 'object' ||
        Array.isArray(payload)
    ) {
        return false;
    }

    const prototype = Object.getPrototypeOf(payload);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        return false;
    }

    const descriptors =
        Object.getOwnPropertyDescriptors(payload);

    for (const key of Reflect.ownKeys(descriptors)) {
        if (
            key !== 'batchSize' ||
            !Object.hasOwn(descriptors[key], 'value')
        ) {
            return false;
        }
    }

    const batchSize =
        descriptors.batchSize?.value ??
        DEFAULT_BATCH_SIZE;

    return (
        Number.isSafeInteger(batchSize) &&
        batchSize >= 1 &&
        batchSize <= MAXIMUM_BATCH_SIZE
    );
}

export async function inspectCommunicationsRecovery(
    payload = {},
) {
    if (!validatePayload(payload)) {
        throw new TypeError(
            'Invalid communications recovery inspection payload.',
        );
    }

    if (!INSPECTION_ACTIVATION.enabled) {
        throw new Error(
            'Communications recovery inspection is disabled.',
        );
    }

    const candidates =
        await inspectExpiredDeliveryLeases(
            payload.batchSize ?? DEFAULT_BATCH_SIZE,
        );

    if (!Array.isArray(candidates)) {
        throw new Error(
            'Invalid communications recovery inspection result.',
        );
    }

    let reconciliationRequired = 0;
    let inspectionRequired = 0;

    for (const candidate of candidates) {
        if (candidate.reconciliationRequired === true) {
            reconciliationRequired++;
        } else {
            inspectionRequired++;
        }
    }

    return Object.freeze({
        inspectedCount: candidates.length,
        reconciliationRequired,
        inspectionRequired,
        recoveredCount: 0,
        automaticRetries: 0,
        providerRequests: 0,
        deliveryAuthorized: false,
    });
}

export function registerCommunicationsRecoveryJob(
    registry,
) {
    if (
        !registry ||
        typeof registry.register !== 'function' ||
        typeof registry.isSealed !== 'function'
    ) {
        throw new TypeError(
            'A valid background job registry is required.',
        );
    }

    if (registry.isSealed()) {
        throw new Error(
            'Background job registry is sealed.',
        );
    }

    // Do not expose an executable handler while disabled.
    if (!INSPECTION_ACTIVATION.enabled) {
        return false;
    }

    registry.register(
        JOB_TYPE.COMMUNICATIONS_RECOVERY_INSPECTION,
        {
            validatePayload,
            execute: async (context) => {
                if (!context || !validatePayload(context.payload)) {
                    throw new TypeError(
                        'Invalid recovery execution context.',
                    );
                }

                if (context.signal?.aborted) {
                    throw new Error(
                        'Recovery inspection was cancelled.',
                    );
                }

                return inspectCommunicationsRecovery(
                    context.payload,
                );
            },
            idempotent: true,
        },
    );

    return true;
}

export const COMMUNICATIONS_RECOVERY_JOB_CAPABILITIES =
    Object.freeze({
        boundedInspectionPrepared: true,
        strictPayloadValidation: true,
        aggregateOnlyResults: true,
        existingRecoveryServiceReused: true,
        registryIntegrationPrepared: true,
        automaticRetryAllowed: false,
        recoveryMutationIntegrated: false,
        providerReconciliationIntegrated: false,
        scheduledExecutionEnabled: false,
        runtimeVerified: false,
        activationReady: false,
        deliveryAuthorized: false,
    });