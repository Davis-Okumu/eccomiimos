import {
    createOutboxConfig,
} from './outbox.config.js';

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

import {
    validateEnvironment,
} from './env.schema.js';

export const backendRoot = fileURLToPath(
    new URL('../../', import.meta.url),
);

const environmentPath = path.join(
    backendRoot,
    '.env',
);

const loaded = dotenv.config({
    path: environmentPath,
    override: false,
    quiet: true,
});

if (
    loaded.error
    && loaded.error.code !== 'ENOENT'
) {
    throw new Error(
        'Unable to load application environment.',
    );
}

const validated = validateEnvironment(process.env);

function deepFreeze(value) {

    if (
        value !== null
        && typeof value === 'object'
        && !Object.isFrozen(value)
    ) {
        for (const child of Object.values(value)) {
            deepFreeze(child);
        }

        Object.freeze(value);
    }

    return value;
}

export const env = deepFreeze(validated);

export const isDevelopment =
    env.NODE_ENV === 'development';

export const isTest =
    env.NODE_ENV === 'test';

export const isProduction =
    env.NODE_ENV === 'production';

export const config = deepFreeze({

    app: {
        name: env.APP_NAME,
        version: env.APP_VERSION,
        environment: env.NODE_ENV,
        host: env.APP_HOST,
        port: env.APP_PORT,
        url: env.APP_URL,
        apiPrefix: env.API_PREFIX,
        timezone: env.APP_TIMEZONE,
        locale: env.APP_LOCALE,
        country: env.APP_COUNTRY,
        currency: env.APP_CURRENCY,
        trustProxy: env.TRUST_PROXY,
        shutdownTimeoutMs: env.SHUTDOWN_TIMEOUT_MS,
    },

    frontend: {
        publicUrl: env.FRONTEND_URL,
        adminUrl: env.ADMIN_URL,
    },

    cors: {
        origins: env.CORS_ALLOWED_ORIGINS,
        credentials: env.CORS_CREDENTIALS,
    },

    database: {
        host: env.DB_HOST,
        port: env.DB_PORT,
        database: env.DB_NAME,
        user: env.DB_USER,
        password: env.DB_PASSWORD,
        connectionLimit: env.DB_CONNECTION_LIMIT,
        queueLimit: env.DB_QUEUE_LIMIT,
        connectTimeout: env.DB_CONNECT_TIMEOUT_MS,
        idleTimeout: env.DB_IDLE_TIMEOUT_MS,
        sslEnabled: env.DB_SSL_ENABLED,
        sslCaPath: env.DB_SSL_CA_PATH,
        timezone: env.DB_TIMEZONE,
        charset: env.DB_CHARSET,
    },

    security: {
        appSecret: env.APP_SECRET,
        encryptionKey: env.DATA_ENCRYPTION_KEY,
        sessionTokenPepper: env.SESSION_TOKEN_PEPPER,
        csrfSecret: env.CSRF_SECRET,
        authCodePepper: env.AUTH_CODE_PEPPER,
        passwordResetPepper: env.PASSWORD_RESET_PEPPER,
        requestBodyLimit: env.REQUEST_BODY_LIMIT,
        csrfEnabled: env.CSRF_ENABLED,
    },

    password: {
        minLength: env.PASSWORD_MIN_LENGTH,
        maxLength: env.PASSWORD_MAX_LENGTH,

        argon2: {
            memoryCost: env.ARGON2_MEMORY_COST,
            timeCost: env.ARGON2_TIME_COST,
            parallelism: env.ARGON2_PARALLELISM,
        },
    },

    auth: {

        admin: {
            cookieName: env.ADMIN_SESSION_COOKIE,
            ttlSeconds: env.ADMIN_SESSION_TTL_SECONDS,
            idleSeconds: env.ADMIN_SESSION_IDLE_SECONDS,
            maxSessions: env.ADMIN_MAX_SESSIONS,
            mfaRequired: env.ADMIN_MFA_REQUIRED,
        },

        client: {
            cookieName: env.CLIENT_SESSION_COOKIE,
            ttlSeconds: env.CLIENT_SESSION_TTL_SECONDS,
            idleSeconds: env.CLIENT_SESSION_IDLE_SECONDS,
            maxSessions: env.CLIENT_MAX_SESSIONS,

            emailVerificationRequired:
                env.CLIENT_EMAIL_VERIFICATION_REQUIRED,
        },

        cookie: {
            secure: env.COOKIE_SECURE,
            httpOnly: true,
            sameSite: env.COOKIE_SAME_SITE,
            domain: env.COOKIE_DOMAIN || undefined,
            path: '/',
        },

        mfa: {
            issuer: env.MFA_ISSUER,
            recoveryCodeCount: env.MFA_RECOVERY_CODE_COUNT,
        },

        codes: {
            ttlSeconds: env.AUTH_CODE_TTL_SECONDS,
            maxAttempts: env.AUTH_CODE_MAX_ATTEMPTS,
        },

        passwordReset: {
            ttlSeconds: env.PASSWORD_RESET_TTL_SECONDS,
        },
    },

    rateLimit: {
        enabled: env.RATE_LIMIT_ENABLED,

        general: {
            windowMs: env.RATE_LIMIT_WINDOW_MS,
            limit: env.RATE_LIMIT_MAX_REQUESTS,
        },

        authentication: {
            windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
            limit: env.AUTH_RATE_LIMIT_MAX_REQUESTS,
        },

        publicForms: {
            windowMs: env.RATE_LIMIT_WINDOW_MS,
            limit: env.PUBLIC_FORM_RATE_LIMIT_MAX_REQUESTS,
        },
    },

    logging: {
        level: env.LOG_LEVEL,
        pretty: env.LOG_PRETTY,

        directory: path.resolve(
            backendRoot,
            env.LOG_DIRECTORY,
        ),
    },

    storage: {
        provider: env.STORAGE_PROVIDER,

        privateDirectory: path.resolve(
            backendRoot,
            env.STORAGE_PRIVATE_DIRECTORY,
        ),

        tempDirectory: path.resolve(
            backendRoot,
            env.STORAGE_TEMP_DIRECTORY,
        ),

        maxFileSizeBytes:
            env.UPLOAD_MAX_FILE_SIZE_MB * 1024 * 1024,

        maxImageSizeBytes:
            env.UPLOAD_MAX_IMAGE_SIZE_MB * 1024 * 1024,

        maxFiles: env.UPLOAD_MAX_FILES,
        signedUrlTtlSeconds: env.SIGNED_URL_TTL_SECONDS,

        s3: {
            endpoint: env.S3_ENDPOINT || undefined,
            region: env.S3_REGION,
            bucket: env.S3_BUCKET,
            accessKeyId: env.S3_ACCESS_KEY_ID,
            secretAccessKey: env.S3_SECRET_ACCESS_KEY,
            forcePathStyle: env.S3_FORCE_PATH_STYLE,
            publicBaseUrl: env.S3_PUBLIC_BASE_URL,
        },
    },

    email: {
        enabled: env.EMAIL_ENABLED,
        provider: env.EMAIL_PROVIDER,
        fromName: env.EMAIL_FROM_NAME,
        fromAddress: env.EMAIL_FROM_ADDRESS,
        replyTo: env.EMAIL_REPLY_TO,

        resend: {
            apiKey: env.RESEND_API_KEY,
        },
    },

    sms: {
        enabled: env.SMS_ENABLED,
        provider: env.SMS_PROVIDER,

        africasTalking: {
            environment: env.AT_ENVIRONMENT,
            username: env.AT_USERNAME,
            apiKey: env.AT_API_KEY,
            senderId: env.AT_SENDER_ID,
        },
    },

    payments: {
        enabled: env.PAYMENTS_ENABLED,
        mode: env.PAYMENTS_MODE,
        timeoutMs: env.PAYMENTS_TIMEOUT_MS,

        card: {
            enabled:
                env.PAYMENTS_ENABLED &&
                env.CARD_PAYMENTS_ENABLED,

            provider: env.CARD_PAYMENT_PROVIDER,
            secretKey: env.PAYSTACK_SECRET_KEY,
            callbackUrl: env.PAYSTACK_CALLBACK_URL,

            minimumMinor:
                Number(env.CARD_PAYMENT_MIN_MINOR) || null,

            maximumMinor:
                Number(env.CARD_PAYMENT_MAX_MINOR) || null,
        },


        mpesa: {
            enabled:
                env.PAYMENTS_ENABLED &&
                env.MPESA_ENABLED,
            environment: env.MPESA_ENVIRONMENT,
            consumerKey: env.MPESA_CONSUMER_KEY,
            consumerSecret: env.MPESA_CONSUMER_SECRET,
            shortcode: env.MPESA_SHORTCODE,
            passkey: env.MPESA_PASSKEY,
            callbackUrl: env.MPESA_CALLBACK_URL,
            transactionType: env.MPESA_TRANSACTION_TYPE,
        },
    },

    maps: {
        provider: env.MAPS_PROVIDER,
        googleApiKey: env.GOOGLE_MAPS_API_KEY,
    },

    outbox: createOutboxConfig({
        publicationEnabled:
            env.OUTBOX_PUBLICATION_ENABLED,

        applicationShutdownTimeoutMs:
            env.SHUTDOWN_TIMEOUT_MS,

        execution: {
            enabled:
                env.OUTBOX_ENABLED,

            maxAttempts:
                env.OUTBOX_MAX_ATTEMPTS,

            concurrency:
                env.OUTBOX_CONCURRENCY,

            claimBatchSize:
                env.OUTBOX_CLAIM_BATCH_SIZE,

            pollingIntervalMs:
                env.OUTBOX_POLLING_INTERVAL_MS,

            leaseDurationMs:
                env.OUTBOX_LEASE_DURATION_MS,

            heartbeatIntervalMs:
                env.OUTBOX_HEARTBEAT_INTERVAL_MS,

            initialRetryDelayMs:
                env.OUTBOX_INITIAL_RETRY_DELAY_MS,

            maximumRetryDelayMs:
                env.OUTBOX_MAXIMUM_RETRY_DELAY_MS,

            shutdownTimeoutMs:
                env.OUTBOX_SHUTDOWN_TIMEOUT_MS,
        },
    }),

    jobs: {
        enabled: env.JOBS_ENABLED,
        schedulingEnabled: env.JOBS_SCHEDULING_ENABLED,

        execution: {
            enabled: env.JOBS_ENABLED,

            concurrency:
                env.JOBS_CONCURRENCY,

            claimBatchSize:
                env.JOBS_CLAIM_BATCH_SIZE,

            pollingIntervalMs:
                env.JOBS_POLLING_INTERVAL_MS,

            leaseDurationMs:
                env.JOBS_LEASE_DURATION_MS,

            heartbeatIntervalMs:
                env.JOBS_HEARTBEAT_INTERVAL_MS,

            initialRetryDelayMs:
                env.JOBS_INITIAL_RETRY_DELAY_MS,

            maximumRetryDelayMs:
                env.JOBS_MAXIMUM_RETRY_DELAY_MS,

            schedulerIntervalMs:
                env.JOBS_SCHEDULER_INTERVAL_MS,

            shutdownTimeoutMs:
                env.JOBS_SHUTDOWN_TIMEOUT_MS,
        },

        // Preserve existing maintenance configuration.
        batchSize: env.JOB_BATCH_SIZE,

        sessionCleanupIntervalSeconds:
            env.SESSION_CLEANUP_INTERVAL_SECONDS,

        authCodeCleanupIntervalSeconds:
            env.AUTH_CODE_CLEANUP_INTERVAL_SECONDS,

        notificationProcessIntervalSeconds:
            env.NOTIFICATION_PROCESS_INTERVAL_SECONDS,

        tempFileCleanupIntervalSeconds:
            env.TEMP_FILE_CLEANUP_INTERVAL_SECONDS,

        tempFileMaxAgeSeconds:
            env.TEMP_FILE_MAX_AGE_SECONDS,

        paymentReconcileIntervalSeconds:
            env.PAYMENT_RECONCILE_INTERVAL_SECONDS,
    },

    business: {
        currency: env.APP_CURRENCY,
        country: env.APP_COUNTRY,
        locale: env.APP_LOCALE,
        timezone: env.APP_TIMEZONE,
        defaultPageSize: env.DEFAULT_PAGE_SIZE,
        maxPageSize: env.MAX_PAGE_SIZE,
        defaultTaxRatePercent: env.DEFAULT_TAX_RATE_PERCENT,

        references: {
            property: env.PROPERTY_REFERENCE_PREFIX,
            project: env.PROJECT_REFERENCE_PREFIX,
            quotation: env.QUOTATION_REFERENCE_PREFIX,
            invoice: env.INVOICE_REFERENCE_PREFIX,
        },
    },

    documentation: {
        enabled: env.SWAGGER_ENABLED,
        path: env.SWAGGER_PATH,
    },
});

export default config;
