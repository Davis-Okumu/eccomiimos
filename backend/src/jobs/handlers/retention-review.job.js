import {
    JOB_TYPE,
} from '../job.constants.js';

import {
    normalizeJobPayload,
} from '../job.policy.js';

import {
    runRetentionMonitoring,
} from '../../modules/audit/retention-monitor.service.js';

/**
 * Retention review background job.
 *
 * Payload is deliberately restricted to null
 * or an empty plain object.
 *
 * The caller cannot supply a disposal instruction,
 * arbitrary table, retention period or cutoff date.
 */

export const RETENTION_REVIEW_JOB_TYPE =
    JOB_TYPE.RETENTION_REVIEW;

export function validateRetentionReviewPayload(payload) {
    const normalized =
        normalizeJobPayload(payload);

    if (normalized === null) {
        return true;
    }

    if (
        typeof normalized !== 'object' ||
        Array.isArray(normalized) ||
        Reflect.ownKeys(normalized).length !== 0
    ) {
        throw new TypeError(
            'Retention review payload must be empty.',
        );
    }

    return true;
}

function assertExecutionSignal(signal) {
    if (
        !signal ||
        typeof signal.throwIfAborted !== 'function'
    ) {
        throw new TypeError(
            'Retention review requires an execution signal.',
        );
    }

    signal.throwIfAborted();
}

/**
 * Read-only execution is safe to repeat.
 *
 * Aggregate results may change between attempts.
 * No destructive or externally visible business
 * mutation is performed by this handler.
 */
export async function executeRetentionReview({
    payload,
    signal,
} = {}) {
    validateRetentionReviewPayload(payload);
    assertExecutionSignal(signal);

    const result = await runRetentionMonitoring({
        signal,
    });

    assertExecutionSignal(signal);

    if (
        result.reviewOnly !== true ||
        result.disposalAuthorized !== false ||
        result.automaticDisposalEnabled !== false
    ) {
        throw new Error(
            'Retention review safety invariant failed.',
        );
    }

    return result;
}

export function createRetentionReviewHandler({
    onReview = () => {},
} = {}) {
    if (typeof onReview !== 'function') {
        throw new TypeError(
            'Invalid retention review reporting callback.',
        );
    }

    return Object.freeze({
        async execute(context) {
            const result = await executeRetentionReview(
                context,
            );

            assertExecutionSignal(context.signal);

            const summary = Object.freeze({
                type: 'retention_review_observed',
                generatedAt: result.generatedAt,
                totalPolicies: result.totalPolicies,
                activePolicies: result.activePolicies,
                inactivePolicies: result.inactivePolicies,
                totalReviewCandidates:
                    result.totalReviewCandidates,
                reviewOnly: true,
                disposalAuthorized: false,
                automaticDisposalEnabled: false,
            });

            try {
                const reported = onReview(summary);

                Promise.resolve(reported).catch(() => {});
            } catch {
                // Reporting must not authorize disposal
                // or change the review execution outcome.
            }

            return result;
        },

        validatePayload: validateRetentionReviewPayload,
        idempotent: true,
    });
}

/**
 * Explicit registration only.
 *
 * Registration does not enqueue jobs, configure
 * schedules or start background execution.
 */
export function registerRetentionReviewJob(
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
            'Cannot register a retention review in a sealed registry.',
        );
    }

    return registry.register(
        RETENTION_REVIEW_JOB_TYPE,
        createRetentionReviewHandler(options),
    );
}
