import {
    readdir,
    readFile,
    lstat,
} from 'node:fs/promises';

import {
    resolve,
} from 'node:path';

import {
    createHash,
} from 'node:crypto';

import {
    MIGRATION_FILENAME_PATTERN,
} from './migration.config.js';

export function calculateMigrationChecksum(buffer) {
    return createHash('sha256')
        .update(buffer)
        .digest('hex');
}

export async function discoverMigrations(settings) {
    const directoryInfo = await lstat(
        settings.directory,
    );

    if (
        !directoryInfo.isDirectory() ||
        directoryInfo.isSymbolicLink()
    ) {
        throw new Error(
            'Invalid migrations directory.',
        );
    }

    const entries = await readdir(
        settings.directory,
        {
            withFileTypes: true,
        },
    );

    const migrations = [];
    const versions = new Set();

    for (const entry of entries) {
        if (entry.isSymbolicLink()) {
            throw new Error(
                'Symbolic links are not permitted in migrations.',
            );
        }

        if (!entry.name.toLowerCase().endsWith('.sql')) {
            continue;
        }

        if (!entry.isFile()) {
            throw new Error(
                'Migration entries must be regular files.',
            );
        }

        const match = entry.name.match(
            MIGRATION_FILENAME_PATTERN,
        );

        if (!match) {
            throw new Error(
                'Invalid migration filename.',
            );
        }

        const version = Number(match[1]);

        if (
            !Number.isSafeInteger(version) ||
            version < 1 ||
            versions.has(version)
        ) {
            throw new Error(
                'Invalid or duplicate migration version.',
            );
        }

        const filePath = resolve(
            settings.directory,
            entry.name,
        );

        const info = await lstat(filePath);

        if (
            !info.isFile() ||
            info.isSymbolicLink() ||
            info.size === 0 ||
            info.size > settings.maxFileSizeBytes
        ) {
            throw new Error(
                'Invalid migration file size or type.',
            );
        }

        const buffer = await readFile(filePath);

        if (
            buffer.length === 0 ||
            buffer.length > settings.maxFileSizeBytes
        ) {
            throw new Error(
                'Invalid migration file size.',
            );
        }

        const sql = new TextDecoder(
            'utf-8',
            {
                fatal: true,
            },
        ).decode(buffer);

        versions.add(version);

        migrations.push(
            Object.freeze({
                version,
                name: match[2],
                filename: entry.name,
                checksum: calculateMigrationChecksum(
                    buffer,
                ),
                sql,
            }),
        );
    }

    return migrations.sort(
        (first, second) =>
            first.version - second.version,
    );
}
