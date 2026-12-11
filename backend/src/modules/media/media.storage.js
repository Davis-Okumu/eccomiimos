import path from 'node:path';

import {
    mkdir,
    writeFile,
    unlink,
    readFile,
} from 'node:fs/promises';

import {
    fileURLToPath,
} from 'node:url';

const storageRoot = fileURLToPath(
    new URL(
        '../../../storage/private/media/',
        import.meta.url,
    ),
);

const keyPattern =
    /^[a-f0-9-]{36}\.(jpg|png|webp)$/i;

function resolveStorageKey(key) {
    if (
        typeof key !== 'string' ||
        !keyPattern.test(key)
    ) {
        throw new TypeError('Invalid media storage key.');
    }

    return path.join(storageRoot, key);
}

export async function writeMediaFile(key, buffer) {
    await mkdir(storageRoot, {
        recursive: true,
        mode: 0o700,
    });

    await writeFile(
        resolveStorageKey(key),
        buffer,
        {
            flag: 'wx',
            mode: 0o600,
        },
    );
}

export async function readMediaFile(key) {
    return readFile(resolveStorageKey(key));
}

export async function removeMediaFile(key) {
    try {
        await unlink(resolveStorageKey(key));
    } catch (error) {
        if (error.code !== 'ENOENT') {
            throw error;
        }
    }
}