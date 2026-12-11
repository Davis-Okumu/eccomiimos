import {
    registerCommunicationsRecoveryJob,
} from './handlers/communications-recovery.job.js';

import { randomUUID } from 'node:crypto';

import {
    createCommunicationBackgroundLifecycle,
} from '../communications/communications-background.lifecycle.js';

import {
    backgroundJobConfig,
    JOB_ACTIVATION_POLICY,
} from '../config/jobs.config.js';

import {
    createJobRegistry,
} from './job.registry.js';

import {
    createJobService,
} from './job.service.js';

import {
    createJobWorker,
} from './job.worker.js';

import {
    createJobScheduler,
} from './job.scheduler.js';

import {
    createCampaignRecoverySchedulingService,
} from '../communications/campaigns/campaign.recovery-scheduling.service.js';

import {
    registerRetentionReviewJob,
} from './handlers/retention-review.job.js';

import {
    registerCampaignRecoveryJob,
} from './handlers/campaign-recovery.job.js';

/**
 * Lifecycle preparation only.
 *
 * No jobs are claimed, enqueued or scheduled
 * until execution has been explicitly authorized.
 */
export function createBackgroundJobLifecycle({
    onEvent = () => {},
    resolveCampaignRecoverySecret,
} = {}) {
    if (typeof onEvent !== 'function') {
        throw new TypeError(
            'Invalid background job event callback.',
        );
    }

    const options = backgroundJobConfig.execution;

    const communicationLifecycle =
        createCommunicationBackgroundLifecycle({
            onEvent: emit,
        });

    const registry = createJobRegistry();

    registerRetentionReviewJob(registry, {
        onReview: emit,
    });

    // Registration remains conditional on communications
    // recovery inspection activation.
    registerCommunicationsRecoveryJob(registry);

    registerCampaignRecoveryJob(registry, {
        resolveSecret:
            resolveCampaignRecoverySecret,

        onRecovery:
            emit,
    });

    registry.seal();

    const workerId = `worker:${randomUUID()}`;

    const jobService = createJobService({
        registry,
        workerId,
        options,
    });

    function emit(event) {
        try {
            const reported = onEvent(
                Object.freeze({ ...event }),
            );

            Promise.resolve(reported).catch(() => {});
        } catch {
            // Observability must not interrupt lifecycle cleanup.
        }
    }

    const worker = createJobWorker({
        jobService,
        options,
        onEvent: emit,
    });

    const campaignRecoveryScheduling =
        createCampaignRecoverySchedulingService({
            onEvent: emit,
        });

    const scheduler = createJobScheduler({
        jobService,
        options,
        onEvent: emit,

        runCampaignRecoveryPass({ signal } = {}) {
            return campaignRecoveryScheduling.runPass({
                limit: 25,
                batchSize: 50,
                signal,
            });
        },
        resolveNextOccurrence() {
            throw new Error(
                'Schedule expression resolution is not configured.',
            );
        },
    });

    let phase = 'initialized';
    let stopPromise = null;

    function getState() {
        return Object.freeze({
            phase,
            enabled: options.enabled,
            executionReady:
                JOB_ACTIVATION_POLICY.executionReady,
            schedulingEnabled: false,
            registeredJobTypes: registry.list(),
            worker: worker.getState(),
            scheduler: scheduler.getState(),

            campaignRecoveryScheduling:
                campaignRecoveryScheduling.inspectState(),

            communicationBackground:
                communicationLifecycle.getState(),

            communicationLifecycleIntegrated: true,

            campaignRecoverySchedulerIntegrated: true,
            campaignRecoveryAutomaticSchedulingEnabled: false,
            automaticRetentionDisposal: false,
        });
    }

    function start() {
        if (phase !== 'initialized') {
            throw new Error(
                'Invalid background job lifecycle transition.',
            );
        }

        if (
            options.enabled ||
            JOB_ACTIVATION_POLICY.executionReady ||
            JOB_ACTIVATION_POLICY.schedulingReady
        ) {
            throw new Error(
                'Background job activation requires lifecycle hardening.',
            );
        }

        communicationLifecycle.start();

        phase = 'disabled';

        emit({
            type: 'background_jobs_disabled',
            registeredHandlerCount: registry.list().length,
        });

        return getState();
    }

    function stop() {
        if (stopPromise) {
            return stopPromise;
        }

        phase = 'stopping';

        campaignRecoveryScheduling.requestShutdown();

        communicationLifecycle.requestShutdown();

        jobService.stopAccepting();

        stopPromise = (async () => {
            const results = await Promise.allSettled([
                Promise.resolve().then(() => worker.stop()),
                Promise.resolve().then(() => scheduler.stop()),
                Promise.resolve().then(
                    () => communicationLifecycle.stop(),
                ),
            ]);

            const workerResult = results[0];
            const schedulerResult = results[1];
            const communicationResult = results[2];

            const state = jobService.getState();

            const drained =
                workerResult.status === 'fulfilled' &&
                workerResult.value?.drained === true &&
                workerResult.value?.timedOut === false &&
                schedulerResult.status === 'fulfilled' &&
                schedulerResult.value === true &&
                communicationResult.status === 'fulfilled' &&
                communicationResult.value === true &&
                communicationLifecycle.getState().drained === true &&
                campaignRecoveryScheduling
                    .inspectState().drained === true &&
                state.activeCount === 0 &&
                state.reservedCount === 0 &&
                !state.claimInProgress;

            if (!drained) {
                jobService.abortActive();

                phase = 'failed';

                emit({
                    type: 'background_jobs_shutdown_failed',
                    drained: false,
                    activeCount: state.activeCount,
                });

                return Object.freeze({
                    drained: false,
                    timedOut:
                        workerResult.value?.timedOut === true ||
                        schedulerResult.value === false,
                    activeCount: state.activeCount,
                });
            }

            phase = 'stopped';

            emit({
                type: 'background_jobs_stopped',
                drained: true,
            });

            return Object.freeze({
                drained: true,
                timedOut: false,
                activeCount: 0,
            });
        })();

        return stopPromise;
    }

    return Object.freeze({
        start,
        stop,
        getState,
    });
}
