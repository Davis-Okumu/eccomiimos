import {
    JOB_TYPE,
} from '../job.constants.js';

import {
    normalizeJobPayload,
} from '../job.policy.js';

import {
    normalizeCampaignPublicId,
    assertCampaignActivationAllowed,
} from '../../communications/campaigns/campaign.policy.js';

import {
    createCampaignRecoveryService,
} from '../../communications/campaigns/campaign.recovery.service.js';

export const CAMPAIGN_RECOVERY_JOB_TYPE =
    JOB_TYPE.CAMPAIGN_RECOVERY;

const LIMITS = Object.freeze({
    defaultBatchSize: 50,
    maximumBatchSize: 100,
    defaultMaximumBatches: 10,
    maximumBatches: 100,
});

const PAYLOAD_FIELDS = new Set([
    'campaignPublicId',
    'afterId',
    'batchSize',
    'maximumBatches',
]);

const COUNTER_FIELDS = Object.freeze([
    'processedBatches',
    'inspectedCount',
    'cancelledCount',
    'expiredCount',
    'releasedCount',
    'uncertainCount',
    'abandonedCount',
    'manualReviewCount',
]);

function boundedInteger(value, maximum, label) {
    if (
        !Number.isSafeInteger(value) ||
        value < 1 ||
        value > maximum
    ) {
        throw new RangeError(
            `Invalid ${label}.`,
        );
    }

    return value;
}

function normalizeCursor(value) {
    if (
        typeof value !== 'string' ||
        !/^(0|[1-9][0-9]{0,19})$/.test(value) ||
        BigInt(value) > 18446744073709551615n
    ) {
        throw new TypeError(
            'Invalid campaign recovery cursor.',
        );
    }

    return value;
}

function assertSignal(signal) {
    if (
        !signal ||
        typeof signal.throwIfAborted !== 'function'
    ) {
        throw new TypeError(
            'Campaign recovery requires an execution signal.',
        );
    }

    signal.throwIfAborted();
}

export function normalizeCampaignRecoveryPayload(input) {
    const payload = normalizeJobPayload(input);

    if (
        !payload ||
        typeof payload !== 'object' ||
        Array.isArray(payload)
    ) {
        throw new TypeError(
            'Campaign recovery payload must be an object.',
        );
    }

    for (const key of Reflect.ownKeys(payload)) {
        if (
            typeof key !== 'string' ||
            !PAYLOAD_FIELDS.has(key)
        ) {
            throw new TypeError(
                'Unsupported campaign recovery payload field.',
            );
        }
    }

    return Object.freeze({
        campaignPublicId:
            normalizeCampaignPublicId(
                payload.campaignPublicId,
            ),

        afterId:
            normalizeCursor(
                payload.afterId ?? '0',
            ),

        batchSize:
            boundedInteger(
                payload.batchSize ??
                    LIMITS.defaultBatchSize,
                LIMITS.maximumBatchSize,
                'campaign recovery batch size',
            ),

        maximumBatches:
            boundedInteger(
                payload.maximumBatches ??
                    LIMITS.defaultMaximumBatches,
                LIMITS.maximumBatches,
                'campaign recovery batch count',
            ),
    });
}

export function validateCampaignRecoveryPayload(payload) {
    normalizeCampaignRecoveryPayload(payload);

    return true;
}

function normalizeCounter(value, name) {
    if (
        !Number.isSafeInteger(value) ||
        value < 0
    ) {
        throw new Error(
            `Invalid recovery counter: ${name}.`,
        );
    }

    return value;
}

function normalizeRecoveryResult(result, payload) {
    if (
        !result ||
        typeof result !== 'object' ||
        result.deliveryAuthorized !== false ||
        result.automaticRetryAllowed !== false ||
        result.providerRequests !== 0
    ) {
        throw new Error(
            'Campaign recovery safety invariant failed.',
        );
    }

    const counters = Object.create(null);

    for (const name of COUNTER_FIELDS) {
        counters[name] = normalizeCounter(
            result[name] ?? 0,
            name,
        );
    }

    const nextCursor = normalizeCursor(
        result.nextCursor ?? payload.afterId,
    );

    if (
        BigInt(nextCursor) <
        BigInt(payload.afterId)
    ) {
        throw new Error(
            'Campaign recovery cursor regressed.',
        );
    }

    const classified =
        counters.cancelledCount +
        counters.expiredCount +
        counters.releasedCount +
        counters.uncertainCount +
        counters.manualReviewCount;

    if (classified !== counters.inspectedCount) {
        throw new Error(
            'Campaign recovery accounting mismatch.',
        );
    }

    if (
        counters.processedBatches >
        payload.maximumBatches
    ) {
        throw new Error(
            'Campaign recovery exceeded batch budget.',
        );
    }

    if (
        counters.inspectedCount >
        payload.batchSize *
            payload.maximumBatches
    ) {
        throw new Error(
            'Campaign recovery exceeded recipient budget.',
        );
    }

    return Object.freeze({
        ...counters,

        campaignPublicId:
            payload.campaignPublicId,

        nextCursor,

        scanExhausted:
            result.scanExhausted === true,

        stopped:
            result.stopped === true,

        continuationRequired:
            result.continuationRequired === true,

        completionReassessed:
            result.completionReassessed === true,

        completionReassessmentFailed:
            result.completionReassessmentFailed === true,

        cancellationReconciled:
            result.cancellationReconciled === true,

        reason:
            typeof result.reason === 'string'
                ? result.reason
                : null,

        providerRequests: 0,
        automaticRetryAllowed: false,
        deliveryAuthorized: false,
    });
}

export function createCampaignRecoveryHandler({
    resolveSecret,
    onRecovery = () => {},
} = {}) {
    if (
        resolveSecret !== undefined &&
        typeof resolveSecret !== 'function'
    ) {
        throw new TypeError(
            'Invalid campaign recovery secret resolver.',
        );
    }

    if (typeof onRecovery !== 'function') {
        throw new TypeError(
            'Invalid campaign recovery observer.',
        );
    }

    /*
     * Shared within this handler instance.
     *
     * This is local concurrency protection only.
     * Cross-process protection requires persistent
     * campaign recovery ownership.
     */
    const activeCampaigns = new Set();

    function report(result) {
        try {
            const event = Object.freeze({
                type: 'campaign_recovery_observed',

                processedBatches:
                    result.processedBatches,

                inspectedCount:
                    result.inspectedCount,

                cancelledCount:
                    result.cancelledCount,

                expiredCount:
                    result.expiredCount,

                releasedCount:
                    result.releasedCount,

                uncertainCount:
                    result.uncertainCount,

                abandonedCount:
                    result.abandonedCount,

                manualReviewCount:
                    result.manualReviewCount,

                continuationRequired:
                    result.continuationRequired,

                completionReassessmentFailed:
                    result.completionReassessmentFailed,

                providerRequests: 0,
                deliveryAuthorized: false,
            });

            Promise.resolve(
                onRecovery(event),
            ).catch(() => {});
        } catch {
            // Reporting must not interrupt cleanup.
        }
    }

    async function execute(context = {}) {
        const payload =
            normalizeCampaignRecoveryPayload(
                context.payload,
            );

        assertSignal(context.signal);
        assertCampaignActivationAllowed();

        if (typeof resolveSecret !== 'function') {
            throw new Error(
                'Campaign recovery credentials are not configured.',
            );
        }

        if (
            activeCampaigns.has(
                payload.campaignPublicId,
            )
        ) {
            throw new Error(
                'Campaign recovery is already active locally.',
            );
        }

        activeCampaigns.add(
            payload.campaignPublicId,
        );

        let recovery = null;

        try {
            const secret = await resolveSecret();

            assertSignal(context.signal);

            if (
                secret === undefined ||
                secret === null
            ) {
                throw new Error(
                    'Campaign recovery credentials unavailable.',
                );
            }

            recovery = createCampaignRecoveryService({
                secret,
            });

            const rawResult =
                await recovery.recoverCampaign({
                    publicId:
                        payload.campaignPublicId,

                    batchSize:
                        payload.batchSize,

                    signal:
                        context.signal,
                });

            const result = normalizeRecoveryResult(
                rawResult,
                {
                    ...payload,
                    afterId: '0',
                    maximumBatches: 1,
                },
            );

            report(result);

            assertSignal(context.signal);

            /*
             * The central job service must not treat an
             * unfinished recovery scan as durable completion.
             *
             * Until a persistent continuation coordinator
             * exists, fail closed rather than silently
             * discarding an unfinished recovery cursor.
             */
            if (
                result.continuationRequired &&
                rawResult.checkpointPersisted !== true
            ) {
                throw new Error(
                    'Campaign recovery continuation was not persisted.',
                );
            }

            if (result.completionReassessmentFailed) {
                throw new Error(
                    'Campaign completion reassessment failed.',
                );
            }

            return result;
        } finally {
            try {
                recovery?.requestShutdown();
            } finally {
                activeCampaigns.delete(
                    payload.campaignPublicId,
                );
            }
        }
    }

    return Object.freeze({
        execute,
        validatePayload:
            validateCampaignRecoveryPayload,

        idempotent: true,
    });
}

export function registerCampaignRecoveryJob(
    registry,
    options = {},
) {
    if (
        !registry ||
        typeof registry.register !== 'function' ||
        typeof registry.isSealed !== 'function'
    ) {
        throw new TypeError(
            'Invalid background job registry.',
        );
    }

    if (registry.isSealed()) {
        throw new Error(
            'Background job registry is sealed.',
        );
    }

    return registry.register(
        CAMPAIGN_RECOVERY_JOB_TYPE,
        createCampaignRecoveryHandler(options),
    );
}

export function getCampaignRecoveryJobCapabilities() {
    return Object.freeze({
        centralJobHandlerPrepared: true,
        restrictedPayloadValidation: true,
        boundedRecoveryExecution: true,
        localCampaignConcurrencyProtection: true,
        executionSignalRequired: true,
        injectedSecretResolution: true,
        aggregateOperationalReporting: true,
        recoveryAccountingValidation: true,
        cursorRegressionProtection: true,
        unfinishedRecoveryFailsClosed: true,

        durableCursorPersistence: true,
        distributedCampaignOwnership: true,
        automaticSuccessorEnqueue: false,
        automaticSchedulingEnabled: false,
        providerRequestsEnabled: false,
        runtimeVerified: false,
        activationReady: false,
    });
}
