import path from 'node:path';

import {
    fileURLToPath,
} from 'node:url';

import {
    mkdir,
    writeFile,
    readFile,
} from 'node:fs/promises';

const storageRoot = fileURLToPath(
    new URL(
        '../../../storage/private/documents/',
        import.meta.url,
    ),
);

function resolvePath(storageKey) {
    if (
        typeof storageKey !== 'string' ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.pdf$/i
            .test(storageKey)
    ) {
        throw new TypeError(
            'Invalid document storage key.',
        );
    }

    return path.join(storageRoot, storageKey);
}

export async function writeDocumentFile(
    storageKey,
    buffer,
) {
    await mkdir(storageRoot, {
        recursive: true,
        mode: 0o700,
    });

    await writeFile(
        resolvePath(storageKey),
        buffer,
        {
            flag: 'wx',
            mode: 0o600,
        },
    );
}

export async function readDocumentFile(storageKey) {
    return readFile(resolvePath(storageKey));
}