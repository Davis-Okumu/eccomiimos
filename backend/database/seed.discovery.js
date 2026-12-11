import {
    readdir,
    lstat,
    readFile,
} from 'node:fs/promises';

import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

import {
    SEED_FILENAME_PATTERN,
} from './seed.config.js';

export async function discoverSeeds(settings) {
    const directory = await lstat(
        settings.seedDirectory,
    );

    if (!directory.isDirectory() || directory.isSymbolicLink()) {
        throw new Error('Invalid seed directory.');
    }

    const entries = await readdir(
        settings.seedDirectory,
        { withFileTypes: true },
    );

    const seeds = [];
    const versions = new Set();

    for (const entry of entries) {
        if (entry.isSymbolicLink()) {
            throw new Error('Seed symbolic links are prohibited.');
        }

        if (!entry.name.endsWith('.seed.js')) {
            continue;
        }

        const match = entry.name.match(
            SEED_FILENAME_PATTERN,
        );

        if (!match || !entry.isFile()) {
            throw new Error('Invalid seed filename.');
        }

        const version = Number(match[1]);

        if (
            !Number.isSafeInteger(version) ||
            version < 1 ||
            versions.has(version)
        ) {
            throw new Error('Invalid or duplicate seed version.');
        }

        versions.add(version);

        const filename = entry.name;

        const path = resolve(
            settings.seedDirectory,
            filename,
        );

        const stat = await lstat(path);

        if (
            !stat.isFile() ||
            stat.isSymbolicLink() ||
            stat.size < 1 ||
            stat.size > settings.maxSeedFileSizeBytes
        ) {
            throw new Error('Invalid seed file.');
        }

        const buffer = await readFile(path);

        if (
            buffer.length < 1 ||
            buffer.length > settings.maxSeedFileSizeBytes
        ) {
            throw new Error('Invalid seed file size.');
        }

        const checksum = createHash('sha256')
            .update(buffer)
            .digest('hex');

        seeds.push(Object.freeze({
            version,
            filename,
            checksum,
            path,
        }));
    }

    return seeds.sort(
        (left, right) => left.version - right.version,
    );
}

export async function loadSeed(seed) {
    const buffer = await readFile(seed.path);

    const checksum = createHash('sha256')
        .update(buffer)
        .digest('hex');

    if (checksum !== seed.checksum) {
        throw new Error('Seed changed after discovery.');
    }

    const module = await import(
        pathToFileURL(seed.path).href
    );

    if (typeof module.up !== 'function') {
        throw new Error('Seed does not export up().');
    }

    return module.up;
}
