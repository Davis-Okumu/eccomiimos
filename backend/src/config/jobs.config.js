import { config } from './env.js';

import {
    normalizeJobExecutionOptions,
} from '../jobs/job.policy.js';

/**
 * Activation remains prohibited until implementation
 * and runtime verification have been completed.
 *
 * Environment settings cannot override these locks.
 */
export const JOB_ACTIVATION_POLICY = Object.freeze({
    executionReady: false,
    schedulingReady: false,
    automaticRetentionDisposal: false,
});

/**
 * Validate execution settings and enforce activation locks.
 *
 * This function does not start workers, create schedules,
 * establish database connections, or perform maintenance.
 */
export function createBackgroundJobConfig(
    overrides = {},
    {
        schedulingEnabled = config.jobs.schedulingEnabled,
    } = {},
) {
    if (
        !overrides ||
        typeof overrides !== 'object' ||
        Array.isArray(overrides) ||
        ![
            Object.prototype,
            null,
        ].includes(Object.getPrototypeOf(overrides))
    ) {
        throw new TypeError(
            'Invalid background job configuration overrides.',
        );
    }

    for (const key of Reflect.ownKeys(overrides)) {
        const descriptor =
            Object.getOwnPropertyDescriptor(
                overrides,
                key,
            );

        if (
            typeof key !== 'string' ||
            !descriptor ||
            !Object.hasOwn(descriptor, 'value')
        ) {
            throw new TypeError(
                'Invalid background job configuration property.',
            );
        }
    }

    const execution = normalizeJobExecutionOptions({
        ...config.jobs.execution,
        ...overrides,
    });

    if (typeof schedulingEnabled !== 'boolean') {
        throw new TypeError(
            'Invalid background scheduling configuration.',
        );
    }

    if (
        execution.enabled &&
        !JOB_ACTIVATION_POLICY.executionReady
    ) {
        throw new Error(
            'Background job execution is not yet authorized.',
        );
    }

    if (
        schedulingEnabled &&
        !execution.enabled
    ) {
        throw new Error(
            'Background scheduling requires job execution.',
        );
    }

    if (
        schedulingEnabled &&
        !JOB_ACTIVATION_POLICY.schedulingReady
    ) {
        throw new Error(
            'Background job scheduling is not yet authorized.',
        );
    }

    if (
        execution.enabled &&
        execution.shutdownTimeoutMs >=
            config.app.shutdownTimeoutMs
    ) {
        throw new RangeError(
            'Job shutdown timeout must be shorter than the application shutdown timeout.',
        );
    }

    return Object.freeze({
        execution,
        schedulingEnabled,
        automaticRetentionDisposal: false,
    });
}

export const backgroundJobConfig =
    createBackgroundJobConfig();