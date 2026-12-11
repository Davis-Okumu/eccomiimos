import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

import {
    getMigrationConfig,
} from './migration.config.js';

import {
    backendRoot,
} from '../src/config/env.js';

export const SEED_TABLE = 'schema_seeds';

export const SEED_FILENAME_PATTERN =
    /^(\d{3,6})_([a-z][a-z0-9_]{0,100})\.seed\.js$/;

export const SEED_COMMANDS = Object.freeze({
    UP: 'up',
    STATUS: 'status',
});

export function getSeedConfig() {
    const migration = getMigrationConfig();

    const digest = createHash('sha256')
        .update(migration.database.toLowerCase())
        .digest('hex')
        .slice(0, 40);

    return Object.freeze({
        ...migration,

        seedDirectory: resolve(
            backendRoot,
            'database',
            'seeds',
        ),

        seedLockName: `eccomiimos:seed:${digest}`,

        maxSeedFileSizeBytes: 2 * 1024 * 1024,
    });
}
