export {
    backendRoot,
    env,
    config,
    isDevelopment,
    isTest,
    isProduction,
} from './env.js';

export {
    environmentSchema,
    validateEnvironment,
} from './env.schema.js';

export { default } from './env.js';

export {
    JOB_ACTIVATION_POLICY,
    createBackgroundJobConfig,
    backgroundJobConfig,
} from './jobs.config.js';


export {
    createOutboxConfig,
    OUTBOX_EXECUTION_STRATEGY,
} from './outbox.config.js';
