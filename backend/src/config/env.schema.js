import {
    OUTBOX_DEFAULTS,
    OUTBOX_LIMITS,
} from '../outbox/outbox.constants.js';

import {
    JOB_LIMITS as OUTBOX_SHARED_LIMITS,
} from '../jobs/job.constants.js';

import {
    normalizeOutboxExecutionOptions,
} from '../outbox/outbox.policy.js';

import { z } from 'zod';

import {
    JOB_DEFAULTS,
    JOB_LIMITS,
} from '../jobs/job.constants.js';

const booleanValue = (defaultValue) =>
    z.enum(['true', 'false'])
        .default(String(defaultValue))
        .transform((value) => value === 'true');

const integerValue = (defaultValue, min, max) =>
    z.string()
        .regex(/^\d+$/)
        .default(String(defaultValue))
        .transform(Number)
        .pipe(z.number().int().min(min).max(max));

const requiredText = (defaultValue) =>
    z.string().trim().min(1).default(defaultValue);

const optionalText = z.string().trim().default('');

const optionalUrl = z.union([
    z.literal(''),
    z.url(),
]).default('');

const optionalEmail = z.union([
    z.literal(''),
    z.email(),
]).default('');

const hexSecret = (length) =>
    z.string().regex(
        new RegExp(`^[a-fA-F0-9]{${length}}$`),
        'Invalid cryptographic secret format.',
    );

const originValue = z.url().refine((value) => {
    try {
        const url = new URL(value);

        return (
            ['http:', 'https:'].includes(url.protocol)
            && url.origin === value
        );
    } catch {
        return false;
    }
}, 'Expected an HTTP or HTTPS origin without a path.');

const originsValue = z.string()
    .default('http://localhost:5173,http://localhost:5174')
    .transform((value) =>
        [...new Set(
            value.split(',')
                .map((origin) => origin.trim())
                .filter(Boolean),
        )],
    )
    .pipe(z.array(originValue).min(1));

export const environmentSchema = z.object({

    // Application
    NODE_ENV: z.enum([
        'development',
        'test',
        'production',
    ]).default('development'),

    APP_NAME: requiredText('Eccomiimos'),
    APP_VERSION: requiredText('1.0.0'),
    APP_HOST: requiredText('127.0.0.1'),
    APP_PORT: integerValue(5000, 1, 65535),
    APP_URL: z.url().default('http://localhost:5000'),

    API_PREFIX: z.string()
        .regex(/^\/[a-zA-Z0-9/_-]+$/)
        .default('/api/v1'),

    APP_TIMEZONE: requiredText('Africa/Nairobi'),
    APP_LOCALE: requiredText('en-KE'),
    APP_COUNTRY: z.string().regex(/^[A-Z]{2}$/).default('KE'),
    APP_CURRENCY: z.string().regex(/^[A-Z]{3}$/).default('KES'),

    TRUST_PROXY: booleanValue(false),
    SHUTDOWN_TIMEOUT_MS: integerValue(10000, 1000, 60000),

    // Frontend applications
    FRONTEND_URL: originValue.default('http://localhost:5173'),
    ADMIN_URL: originValue.default('http://localhost:5174'),
    CORS_ALLOWED_ORIGINS: originsValue,
    CORS_CREDENTIALS: booleanValue(true),

    // Database
    DB_HOST: requiredText('127.0.0.1'),
    DB_PORT: integerValue(3306, 1, 65535),
    DB_NAME: requiredText('eccomiimos'),
    DB_USER: requiredText('eccomiimos_app'),
    DB_PASSWORD: z.string().default(''),

    DB_CONNECTION_LIMIT: integerValue(10, 1, 100),
    DB_QUEUE_LIMIT: integerValue(100, 1, 10000),
    DB_CONNECT_TIMEOUT_MS: integerValue(10000, 1000, 120000),
    DB_IDLE_TIMEOUT_MS: integerValue(60000, 1000, 3600000),

    DB_SSL_ENABLED: booleanValue(false),
    DB_SSL_CA_PATH: optionalText,
    DB_TIMEZONE: z.literal('Z').default('Z'),
    DB_CHARSET: z.literal('utf8mb4').default('utf8mb4'),

    // Security
    APP_SECRET: hexSecret(128),
    DATA_ENCRYPTION_KEY: hexSecret(64),
    SESSION_TOKEN_PEPPER: hexSecret(64),
    CSRF_SECRET: hexSecret(64),
    AUTH_CODE_PEPPER: hexSecret(64),
    PASSWORD_RESET_PEPPER: hexSecret(64),

    REQUEST_BODY_LIMIT: z.string()
        .regex(/^\d+(kb|mb)$/i)
        .default('1mb'),

    // Password hashing
    ARGON2_MEMORY_COST: integerValue(19456, 19456, 262144),
    ARGON2_TIME_COST: integerValue(2, 2, 10),
    ARGON2_PARALLELISM: integerValue(1, 1, 8),

    PASSWORD_MIN_LENGTH: integerValue(12, 8, 128),
    PASSWORD_MAX_LENGTH: integerValue(128, 12, 256),

    // Administrator authentication
    ADMIN_SESSION_COOKIE: requiredText(
        'eccomiimos_admin_session',
    ),

    ADMIN_SESSION_TTL_SECONDS: integerValue(
        43200, 300, 604800,
    ),

    ADMIN_SESSION_IDLE_SECONDS: integerValue(
        1800, 60, 86400,
    ),

    ADMIN_MAX_SESSIONS: integerValue(5, 1, 50),
    ADMIN_MFA_REQUIRED: booleanValue(true),

    // Client authentication
    CLIENT_SESSION_COOKIE: requiredText(
        'eccomiimos_client_session',
    ),

    CLIENT_SESSION_TTL_SECONDS: integerValue(
        604800, 300, 2592000,
    ),

    CLIENT_SESSION_IDLE_SECONDS: integerValue(
        86400, 60, 604800,
    ),

    CLIENT_MAX_SESSIONS: integerValue(10, 1, 100),
    CLIENT_EMAIL_VERIFICATION_REQUIRED: booleanValue(true),

    // Cookies
    COOKIE_SECURE: booleanValue(false),

    COOKIE_SAME_SITE: z.enum([
        'strict',
        'lax',
        'none',
    ]).default('lax'),

    COOKIE_DOMAIN: optionalText,
    CSRF_ENABLED: booleanValue(true),

    // MFA and authentication codes
    MFA_ISSUER: requiredText('Eccomiimos'),
    MFA_RECOVERY_CODE_COUNT: integerValue(10, 5, 20),
    AUTH_CODE_TTL_SECONDS: integerValue(300, 60, 1800),
    AUTH_CODE_MAX_ATTEMPTS: integerValue(5, 1, 10),
    PASSWORD_RESET_TTL_SECONDS: integerValue(1800, 300, 86400),

    // Rate limiting
    RATE_LIMIT_ENABLED: booleanValue(true),
    RATE_LIMIT_WINDOW_MS: integerValue(900000, 1000, 86400000),
    RATE_LIMIT_MAX_REQUESTS: integerValue(300, 1, 100000),

    AUTH_RATE_LIMIT_WINDOW_MS: integerValue(
        900000, 1000, 86400000,
    ),

    AUTH_RATE_LIMIT_MAX_REQUESTS: integerValue(10, 1, 1000),
    PUBLIC_FORM_RATE_LIMIT_MAX_REQUESTS: integerValue(
        10, 1, 1000,
    ),

    // Logging
    LOG_LEVEL: z.enum([
        'fatal',
        'error',
        'warn',
        'info',
        'debug',
        'trace',
        'silent',
    ]).default('debug'),

    LOG_PRETTY: booleanValue(true),
    LOG_DIRECTORY: requiredText('logs'),

    // Storage
    STORAGE_PROVIDER: z.enum([
        'local',
        's3',
    ]).default('local'),

    STORAGE_PRIVATE_DIRECTORY: requiredText('storage/private'),
    STORAGE_TEMP_DIRECTORY: requiredText('storage/temp'),

    UPLOAD_MAX_FILE_SIZE_MB: integerValue(20, 1, 500),
    UPLOAD_MAX_IMAGE_SIZE_MB: integerValue(10, 1, 100),
    UPLOAD_MAX_FILES: integerValue(10, 1, 100),
    SIGNED_URL_TTL_SECONDS: integerValue(900, 60, 86400),

    // S3
    S3_ENDPOINT: optionalUrl,
    S3_REGION: optionalText,
    S3_BUCKET: optionalText,
    S3_ACCESS_KEY_ID: optionalText,
    S3_SECRET_ACCESS_KEY: optionalText,
    S3_FORCE_PATH_STYLE: booleanValue(false),
    S3_PUBLIC_BASE_URL: optionalUrl,

    // Email
    EMAIL_ENABLED: booleanValue(false),
    EMAIL_PROVIDER: z.literal('resend').default('resend'),
    EMAIL_FROM_NAME: requiredText('Eccomiimos'),
    EMAIL_FROM_ADDRESS: optionalEmail,
    EMAIL_REPLY_TO: optionalEmail,
    RESEND_API_KEY: optionalText,

    // SMS
    SMS_ENABLED: booleanValue(false),

    SMS_PROVIDER: z.literal(
        'africas-talking',
    ).default('africas-talking'),

    AT_ENVIRONMENT: z.enum([
        'sandbox',
        'production',
    ]).default('sandbox'),

    AT_USERNAME: optionalText,
    AT_API_KEY: optionalText,
    AT_SENDER_ID: optionalText,

    // Online payment providers
    PAYMENTS_ENABLED: booleanValue(false),

    PAYMENTS_MODE: z.enum([
        'sandbox',
        'production',
    ]).default('sandbox'),

    PAYMENTS_TIMEOUT_MS: integerValue(
        30000, 1000, 60000,
    ),

    CARD_PAYMENTS_ENABLED: booleanValue(false),

    CARD_PAYMENT_PROVIDER:
        z.literal('paystack').default('paystack'),

    PAYSTACK_WEBHOOK_SIGNING_SECRET: z.string()
        .trim()
        .max(256)
        .regex(/^(?:whsec_[^\s]+)?$/)
        .default(''),

    PAYSTACK_WEBHOOK_PREVIOUS_SIGNING_SECRET: z.string()
        .trim()
        .max(256)
        .regex(/^(?:whsec_[^\s]+)?$/)
        .default(''),
    PAYSTACK_SECRET_KEY: optionalText,
    PAYSTACK_CALLBACK_URL: optionalUrl,

    CARD_PAYMENT_MIN_MINOR: z.string()
        .regex(/^(?:|[1-9]\d{0,14})$/)
        .default(''),

    CARD_PAYMENT_MAX_MINOR: z.string()
        .regex(/^(?:|[1-9]\d{0,14})$/)
        .default(''),

    // M-Pesa
    MPESA_PAYMENT_PROVIDER: z.enum([
        'daraja',
        'paystack',
    ]).default('daraja'),

    MPESA_ENABLED: booleanValue(false),

    MPESA_PAYMENT_MIN_MINOR: integerValue(
        100,
        100,
        999999999999900,
    ),

    MPESA_PAYMENT_MAX_MINOR: integerValue(
        15000000,
        100,
        999999999999900,
    ),

    MPESA_ENVIRONMENT: z.enum([
        'sandbox',
        'production',
    ]).default('sandbox'),

    MPESA_CONSUMER_KEY: optionalText,
    MPESA_CONSUMER_SECRET: optionalText,
    MPESA_SHORTCODE: optionalText,
    MPESA_PASSKEY: optionalText,
    MPESA_CALLBACK_URL: optionalUrl,

    MPESA_TRANSACTION_TYPE: z.enum([
        'CustomerPayBillOnline',
        'CustomerBuyGoodsOnline',
    ]).default('CustomerPayBillOnline'),

    // Maps
    MAPS_PROVIDER: z.enum([
        'openstreetmap',
        'google',
    ]).default('openstreetmap'),

    GOOGLE_MAPS_API_KEY: optionalText,

    // Transactional outbox
    OUTBOX_ENABLED: booleanValue(false),

    OUTBOX_PUBLICATION_ENABLED: booleanValue(false),

    OUTBOX_MAX_ATTEMPTS: integerValue(
        OUTBOX_DEFAULTS.maxAttempts,
        1,
        OUTBOX_LIMITS.maximumAttempts,
    ),

    OUTBOX_CONCURRENCY: integerValue(
        OUTBOX_DEFAULTS.concurrency,
        1,
        OUTBOX_LIMITS.maximumConcurrency,
    ),

    OUTBOX_CLAIM_BATCH_SIZE: integerValue(
        OUTBOX_DEFAULTS.claimBatchSize,
        1,
        OUTBOX_LIMITS.maximumClaimBatchSize,
    ),

    OUTBOX_POLLING_INTERVAL_MS: integerValue(
        OUTBOX_DEFAULTS.pollingIntervalMs,
        OUTBOX_SHARED_LIMITS.minimumPollingIntervalMs,
        OUTBOX_SHARED_LIMITS.maximumPollingIntervalMs,
    ),

    OUTBOX_LEASE_DURATION_MS: integerValue(
        OUTBOX_DEFAULTS.leaseDurationMs,
        OUTBOX_SHARED_LIMITS.minimumLeaseDurationMs,
        OUTBOX_SHARED_LIMITS.maximumLeaseDurationMs,
    ),

    OUTBOX_HEARTBEAT_INTERVAL_MS: integerValue(
        OUTBOX_DEFAULTS.heartbeatIntervalMs,
        OUTBOX_SHARED_LIMITS.minimumHeartbeatIntervalMs,
        OUTBOX_SHARED_LIMITS.maximumHeartbeatIntervalMs,
    ),

    OUTBOX_INITIAL_RETRY_DELAY_MS: integerValue(
        OUTBOX_DEFAULTS.initialRetryDelayMs,
        1000,
        3600000,
    ),

    OUTBOX_MAXIMUM_RETRY_DELAY_MS: integerValue(
        OUTBOX_DEFAULTS.maximumRetryDelayMs,
        1000,
        3600000,
    ),

    OUTBOX_SHUTDOWN_TIMEOUT_MS: integerValue(
        OUTBOX_DEFAULTS.shutdownTimeoutMs,
        OUTBOX_SHARED_LIMITS.minimumShutdownTimeoutMs,
        OUTBOX_SHARED_LIMITS.maximumShutdownTimeoutMs,
    ),

    // Background jobs
    JOBS_ENABLED: booleanValue(false),
    JOBS_SCHEDULING_ENABLED: booleanValue(false),

    JOBS_CONCURRENCY: integerValue(
        JOB_DEFAULTS.concurrency,
        1,
        JOB_LIMITS.maximumConcurrency,
    ),

    JOBS_CLAIM_BATCH_SIZE: integerValue(
        JOB_DEFAULTS.claimBatchSize,
        1,
        JOB_LIMITS.maximumClaimBatchSize,
    ),

    JOBS_POLLING_INTERVAL_MS: integerValue(
        JOB_DEFAULTS.pollingIntervalMs,
        JOB_LIMITS.minimumPollingIntervalMs,
        JOB_LIMITS.maximumPollingIntervalMs,
    ),

    JOBS_LEASE_DURATION_MS: integerValue(
        JOB_DEFAULTS.leaseDurationMs,
        JOB_LIMITS.minimumLeaseDurationMs,
        JOB_LIMITS.maximumLeaseDurationMs,
    ),

    JOBS_HEARTBEAT_INTERVAL_MS: integerValue(
        JOB_DEFAULTS.heartbeatIntervalMs,
        JOB_LIMITS.minimumHeartbeatIntervalMs,
        JOB_LIMITS.maximumHeartbeatIntervalMs,
    ),

    JOBS_INITIAL_RETRY_DELAY_MS: integerValue(
        JOB_DEFAULTS.initialRetryDelayMs,
        JOB_LIMITS.minimumRetryDelayMs,
        JOB_LIMITS.maximumRetryDelayMs,
    ),

    JOBS_MAXIMUM_RETRY_DELAY_MS: integerValue(
        JOB_DEFAULTS.maximumRetryDelayMs,
        JOB_LIMITS.minimumRetryDelayMs,
        JOB_LIMITS.maximumRetryDelayMs,
    ),

    JOBS_SCHEDULER_INTERVAL_MS: integerValue(
        JOB_DEFAULTS.schedulerIntervalMs,
        JOB_LIMITS.minimumSchedulerIntervalMs,
        JOB_LIMITS.maximumSchedulerIntervalMs,
    ),

    JOBS_SHUTDOWN_TIMEOUT_MS: integerValue(
        JOB_DEFAULTS.shutdownTimeoutMs,
        JOB_LIMITS.minimumShutdownTimeoutMs,
        JOB_LIMITS.maximumShutdownTimeoutMs,
    ),

    // Legacy maintenance batch configuration.
    // This is not the execution engine claim batch size.
    JOB_BATCH_SIZE: integerValue(50, 1, 1000),

    SESSION_CLEANUP_INTERVAL_SECONDS: integerValue(
        3600, 60, 86400,
    ),

    AUTH_CODE_CLEANUP_INTERVAL_SECONDS: integerValue(
        900, 60, 86400,
    ),

    NOTIFICATION_PROCESS_INTERVAL_SECONDS: integerValue(
        60, 10, 86400,
    ),

    TEMP_FILE_CLEANUP_INTERVAL_SECONDS: integerValue(
        3600, 60, 86400,
    ),

    TEMP_FILE_MAX_AGE_SECONDS: integerValue(
        86400, 300, 604800,
    ),

    PAYMENT_RECONCILE_INTERVAL_SECONDS: integerValue(
        60, 10, 86400,
    ),

    // Business
    DEFAULT_PAGE_SIZE: integerValue(20, 1, 100),
    MAX_PAGE_SIZE: integerValue(100, 1, 500),

    PROPERTY_REFERENCE_PREFIX: requiredText('ECP'),
    PROJECT_REFERENCE_PREFIX: requiredText('ECJ'),
    QUOTATION_REFERENCE_PREFIX: requiredText('ECQ'),
    INVOICE_REFERENCE_PREFIX: requiredText('ECI'),

    DEFAULT_TAX_RATE_PERCENT: z.string()
        .regex(/^\d+(\.\d{1,4})?$/)
        .default('0')
        .refine(
            (value) => Number(value) <= 100,
            'Tax rate must not exceed 100 percent.',
        ),

    // Documentation
    SWAGGER_ENABLED: booleanValue(true),

    SWAGGER_PATH: z.string()
        .regex(/^\/[a-zA-Z0-9/_-]+$/)
        .default('/api/docs'),

}).superRefine((value, context) => {

    const issue = (field, message) => {
        context.addIssue({
            code: 'custom',
            path: [field],
            message,
        });
    };

    const requireFields = (fields) => {
        for (const field of fields) {
            if (!value[field]) {
                issue(field, 'Required for enabled integration.');
            }
        }
    };

    const secretFields = [
        'APP_SECRET',
        'DATA_ENCRYPTION_KEY',
        'SESSION_TOKEN_PEPPER',
        'CSRF_SECRET',
        'AUTH_CODE_PEPPER',
        'PASSWORD_RESET_PEPPER',
    ];

    const secrets = secretFields.map(
        (field) => value[field],
    );

    if (new Set(secrets).size !== secrets.length) {
        issue('APP_SECRET', 'Secrets must be independent.');
    }

    if (value.PASSWORD_MIN_LENGTH > value.PASSWORD_MAX_LENGTH) {
        issue(
            'PASSWORD_MAX_LENGTH',
            'Maximum password length is below minimum.',
        );
    }

    if (
        value.ADMIN_SESSION_IDLE_SECONDS
        > value.ADMIN_SESSION_TTL_SECONDS
    ) {
        issue(
            'ADMIN_SESSION_IDLE_SECONDS',
            'Idle timeout exceeds session lifetime.',
        );
    }

    if (
        value.CLIENT_SESSION_IDLE_SECONDS
        > value.CLIENT_SESSION_TTL_SECONDS
    ) {
        issue(
            'CLIENT_SESSION_IDLE_SECONDS',
            'Idle timeout exceeds session lifetime.',
        );
    }

    if (
        value.ADMIN_SESSION_COOKIE
        === value.CLIENT_SESSION_COOKIE
    ) {
        issue(
            'CLIENT_SESSION_COOKIE',
            'Administrator and client cookies must differ.',
        );
    }

    if (
        value.COOKIE_SAME_SITE === 'none'
        && !value.COOKIE_SECURE
    ) {
        issue(
            'COOKIE_SECURE',
            'SameSite=None requires secure cookies.',
        );
    }

    if (value.DEFAULT_PAGE_SIZE > value.MAX_PAGE_SIZE) {
        issue(
            'DEFAULT_PAGE_SIZE',
            'Default page size exceeds maximum.',
        );
    }

    if (
        value.UPLOAD_MAX_IMAGE_SIZE_MB
        > value.UPLOAD_MAX_FILE_SIZE_MB
    ) {
        issue(
            'UPLOAD_MAX_IMAGE_SIZE_MB',
            'Image limit exceeds overall file limit.',
        );
    }

    if (
        !value.CORS_ALLOWED_ORIGINS.includes(value.ADMIN_URL)
        || !value.CORS_ALLOWED_ORIGINS.includes(value.FRONTEND_URL)
    ) {
        issue(
            'CORS_ALLOWED_ORIGINS',
            'Both application origins must be permitted.',
        );
    }

    try {
        new Intl.DateTimeFormat('en', {
            timeZone: value.APP_TIMEZONE,
        });
    } catch {
        issue('APP_TIMEZONE', 'Invalid timezone.');
    }

    if (value.STORAGE_PROVIDER === 's3') {
        requireFields([
            'S3_REGION',
            'S3_BUCKET',
            'S3_ACCESS_KEY_ID',
            'S3_SECRET_ACCESS_KEY',
        ]);
    }

    if (value.EMAIL_ENABLED) {
        requireFields([
            'EMAIL_FROM_ADDRESS',
            'RESEND_API_KEY',
        ]);
    }

    if (value.SMS_ENABLED) {
        requireFields([
            'AT_USERNAME',
            'AT_API_KEY',
        ]);
    }

    if (
        value.PAYMENTS_ENABLED &&
        value.CARD_PAYMENTS_ENABLED
    ) {
        requireFields([
            'PAYSTACK_SECRET_KEY',
            'PAYSTACK_CALLBACK_URL',
            'CARD_PAYMENT_MIN_MINOR',
            'CARD_PAYMENT_MAX_MINOR',
        ]);

        const prefix = value.PAYMENTS_MODE === 'production'
            ? 'sk_live_'
            : 'sk_test_';

        if (
            !value.PAYSTACK_SECRET_KEY.startsWith(prefix)
        ) {
            issue(
                'PAYSTACK_SECRET_KEY',
                'Provider environment mismatch.',
            );
        }

        if (value.PAYSTACK_CALLBACK_URL) {
            const callback = new URL(
                value.PAYSTACK_CALLBACK_URL,
            );

            if (
                callback.protocol !== 'https:' ||
                callback.username ||
                callback.password
            ) {
                issue(
                    'PAYSTACK_CALLBACK_URL',
                    'A secure HTTPS callback is required.',
                );
            }
        }

        const minimum = Number(
            value.CARD_PAYMENT_MIN_MINOR,
        );

        const maximum = Number(
            value.CARD_PAYMENT_MAX_MINOR,
        );

        if (
            !Number.isSafeInteger(minimum) ||
            !Number.isSafeInteger(maximum) ||
            minimum <= 0 ||
            maximum < minimum
        ) {
            issue(
                'CARD_PAYMENT_MAX_MINOR',
                'Invalid card payment limits.',
            );
        }
    }

    if (
        value.PAYMENTS_ENABLED &&
        value.MPESA_ENABLED &&
        value.MPESA_ENVIRONMENT !== value.PAYMENTS_MODE
    ) {
        issue(
            'MPESA_ENVIRONMENT',
            'Provider environment mismatch.',
        );
    }

    if (
        value.MPESA_ENABLED &&
        value.MPESA_PAYMENT_PROVIDER === 'daraja'
    ) {
        requireFields([
            'MPESA_CONSUMER_KEY',
            'MPESA_CONSUMER_SECRET',
            'MPESA_SHORTCODE',
            'MPESA_PASSKEY',
            'MPESA_CALLBACK_URL',
        ]);

        if (
            value.MPESA_CALLBACK_URL
            && !value.MPESA_CALLBACK_URL.startsWith('https://')
        ) {
            issue(
                'MPESA_CALLBACK_URL',
                'Payment callback must use HTTPS.',
            );
        }
    }

    if (
        value.MPESA_PAYMENT_MIN_MINOR % 100 !== 0 ||
        value.MPESA_PAYMENT_MAX_MINOR % 100 !== 0 ||
        value.MPESA_PAYMENT_MAX_MINOR <
            value.MPESA_PAYMENT_MIN_MINOR
    ) {
        issue(
            'MPESA_PAYMENT_MAX_MINOR',
            'M-Pesa limits must be ordered whole-shilling amounts.',
        );
    }

    if (
        value.PAYMENTS_ENABLED &&
        value.MPESA_ENABLED &&
        value.MPESA_PAYMENT_PROVIDER === 'paystack'
    ) {
        requireFields([
            'PAYSTACK_SECRET_KEY',
            'PAYSTACK_CALLBACK_URL',
        ]);

        const expectedPrefix =
            value.PAYMENTS_MODE === 'production'
                ? 'sk_live_'
                : 'sk_test_';

        if (
            !String(value.PAYSTACK_SECRET_KEY || '')
                .startsWith(expectedPrefix)
        ) {
            issue(
                'PAYSTACK_SECRET_KEY',
                'Paystack credential environment mismatch.',
            );
        }

        if (
            !String(value.PAYSTACK_CALLBACK_URL || '')
                .startsWith('https://')
        ) {
            issue(
                'PAYSTACK_CALLBACK_URL',
                'Payment callback must use HTTPS.',
            );
        }
    }

    if (value.MAPS_PROVIDER === 'google') {
        requireFields(['GOOGLE_MAPS_API_KEY']);
    }

    if (value.DB_SSL_ENABLED) {
        requireFields(['DB_SSL_CA_PATH']);
    }

    if (value.NODE_ENV === 'production') {

        if (!value.DB_PASSWORD) {
            issue('DB_PASSWORD', 'Database password is required.');
        }

        if (value.DB_USER.toLowerCase() === 'root') {
            issue('DB_USER', 'Production must not use root.');
        }

        if (!value.COOKIE_SECURE) {
            issue('COOKIE_SECURE', 'Production requires HTTPS cookies.');
        }

        if (!value.CSRF_ENABLED) {
            issue('CSRF_ENABLED', 'Production requires CSRF protection.');
        }

        if (!value.RATE_LIMIT_ENABLED) {
            issue('RATE_LIMIT_ENABLED', 'Production requires rate limiting.');
        }

        if (!value.ADMIN_MFA_REQUIRED) {
            issue('ADMIN_MFA_REQUIRED', 'Production requires administrator MFA.');
        }

        if (value.LOG_PRETTY) {
            issue('LOG_PRETTY', 'Production requires structured logs.');
        }

        if (['debug', 'trace'].includes(value.LOG_LEVEL)) {
            issue('LOG_LEVEL', 'Unsafe production logging level.');
        }

        if (value.SWAGGER_ENABLED) {
            issue('SWAGGER_ENABLED', 'Disable public production documentation.');
        }

        for (const field of [
            'APP_URL',
            'FRONTEND_URL',
            'ADMIN_URL',
        ]) {
            if (!value[field].startsWith('https://')) {
                issue(field, 'Production requires HTTPS.');
            }
        }

        for (const origin of value.CORS_ALLOWED_ORIGINS) {
            if (!origin.startsWith('https://')) {
                issue(
                    'CORS_ALLOWED_ORIGINS',
                    'Production origins must use HTTPS.',
                );
            }
        }
    }
});

export function validateEnvironment(input) {

    const result = environmentSchema.safeParse(input);

    if (!result.success) {

        // Do not include raw values or complete Zod errors,
        // because environment values may contain credentials.
        const fields = [
            ...new Set(
                result.error.issues.map(
                    (issue) => issue.path.join('.') || 'environment',
                ),
            ),
        ];

        throw new Error(
            `Invalid environment configuration: ${fields.join(', ')}`,
        );
    }

    return result.data;
}
