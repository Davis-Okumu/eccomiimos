import {
    resolve,
} from 'node:path';

import {
    createHash,
} from 'node:crypto';

import {
    readFileSync,
} from 'node:fs';

import {
    z,
} from 'zod';

import {
    backendRoot,
    config,
} from '../src/config/env.js';

export const MIGRATION_STATUS = Object.freeze({
    APPLYING: 'applying',
    APPLIED: 'applied',
    FAILED: 'failed',
});

export const MIGRATION_COMMANDS = Object.freeze({
    UP: 'up',
    DOWN: 'down',
    STATUS: 'status',
    PROVISION: 'provision',
});

export const MIGRATION_TABLE = 'schema_migrations';

export const MIGRATION_FILENAME_PATTERN =
    /^(\d{3,6})_([a-z][a-z0-9_]{0,100})\.sql$/;

const integerValue = (minimum, maximum) =>
    z.string()
        .regex(/^\d+$/)
        .transform(Number)
        .pipe(
            z.number()
                .int()
                .min(minimum)
                .max(maximum),
        );

const migrationEnvironmentSchema = z.object({
    DB_MIGRATION_HOST:
        z.string().trim().min(1).max(255),

    DB_MIGRATION_PORT:
        integerValue(1, 65535),

    DB_MIGRATION_NAME:
        z.string()
            .regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/),

    DB_MIGRATION_USER:
        z.string().trim().min(1).max(32),

    DB_MIGRATION_PASSWORD:
        z.string().min(1).max(1024),

    DB_MIGRATION_CONNECT_TIMEOUT_MS:
        integerValue(1000, 120000),

    DB_MIGRATION_SSL_ENABLED:
        z.enum(['true', 'false'])
            .transform((value) => value === 'true'),

    DB_MIGRATION_SSL_CA_PATH:
        z.string().trim().default(''),

    DB_MIGRATION_LOCK_TIMEOUT_SECONDS:
        integerValue(1, 300),
});

export function validateDatabaseIdentifier(value) {
    if (
        typeof value !== 'string' ||
        !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(value)
    ) {
        throw new Error(
            'Invalid migration database identifier.',
        );
    }

    return value;
}

function readMigrationEnvironment() {
    const result = migrationEnvironmentSchema.safeParse(
        process.env,
    );

    if (!result.success) {
        const fields = [
            ...new Set(
                result.error.issues.map(
                    (issue) => String(issue.path[0] ?? 'configuration'),
                ),
            ),
        ];

        throw new Error(
            'Invalid or missing migration configuration: ' +
            fields.join(', '),
        );
    }

    return result.data;
}

function validateMigrationAccount(settings) {
    const user = settings.DB_MIGRATION_USER.toLowerCase();

    if (
        user === 'root' ||
        user === config.database.user.toLowerCase()
    ) {
        throw new Error(
            'Migration credentials must use a separate non-root account.',
        );
    }

    if (
        settings.DB_MIGRATION_PASSWORD.trim().length === 0
    ) {
        throw new Error(
            'A non-empty migration password is required.',
        );
    }

    if (
        config.database.password &&
        settings.DB_MIGRATION_PASSWORD === config.database.password
    ) {
        throw new Error(
            'Migration and application passwords must be different.',
        );
    }
}

function createMigrationSslOptions(settings) {
    if (!settings.DB_MIGRATION_SSL_ENABLED) {
        if (settings.DB_MIGRATION_SSL_CA_PATH) {
            throw new Error(
                'Migration CA configuration requires TLS.',
            );
        }

        if (config.app.environment === 'production') {
            throw new Error(
                'Migration TLS is required in production.',
            );
        }

        return undefined;
    }

    const options = {
        rejectUnauthorized: true,
        minVersion: 'TLSv1.2',
    };

    if (settings.DB_MIGRATION_SSL_CA_PATH) {
        try {
            options.ca = readFileSync(
                resolve(
                    backendRoot,
                    settings.DB_MIGRATION_SSL_CA_PATH,
                ),
                'utf8',
            );
        } catch {
            throw new Error(
                'Unable to read the migration TLS CA certificate.',
            );
        }
    }

    return Object.freeze(options);
}

export function getMigrationConfig() {
    const settings = readMigrationEnvironment();

    const database = validateDatabaseIdentifier(
        settings.DB_MIGRATION_NAME,
    );

    if (database !== config.database.database) {
        throw new Error(
            'Migration and application database names must match.',
        );
    }

    validateMigrationAccount(settings);

    const ssl = createMigrationSslOptions(settings);

    const lockDigest = createHash('sha256')
        .update(database.toLowerCase())
        .digest('hex')
        .slice(0, 40);

    return Object.freeze({
        database,

        user: settings.DB_MIGRATION_USER,
        password: settings.DB_MIGRATION_PASSWORD,

        host: settings.DB_MIGRATION_HOST,
        port: settings.DB_MIGRATION_PORT,

        connectTimeout:
            settings.DB_MIGRATION_CONNECT_TIMEOUT_MS,

        charset: config.database.charset,
        timezone: 'Z',
        ssl,

        directory: resolve(
            backendRoot,
            'database',
            'migrations',
        ),

        lockName: `eccomiimos:migration:${lockDigest}`,

        lockTimeoutSeconds:
            settings.DB_MIGRATION_LOCK_TIMEOUT_SECONDS,

        maxFileSizeBytes: 5 * 1024 * 1024,
    });
}
