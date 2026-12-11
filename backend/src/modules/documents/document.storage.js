import {
    config,
} from '../../config/env.js';

import {
    DOCUMENT_MAX_BYTES,
} from './document-lifecycle.policy.js';

import {
    createPrivateDocumentStorage,
} from './document-private-storage.js';

function getStorage() {
    return createPrivateDocumentStorage({
        privateRoot: config.storage.privateDirectory,

        provider: config.storage.provider,

        maximumBytes: Math.min(
            config.storage.maxFileSizeBytes,
            DOCUMENT_MAX_BYTES,
        ),
    });
}

export async function writeDocumentFile(
    storageKey,
    buffer,
) {
    return getStorage().write(
        storageKey,
        buffer,
    );
}

export async function readDocumentFile(
    storageKey,
    expectedSize,
) {
    return getStorage().read(
        storageKey,
        expectedSize,
    );
}
