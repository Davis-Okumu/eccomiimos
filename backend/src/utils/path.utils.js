import path from 'node:path';

export function isPathInside(root, candidate) {
    const relative = path.relative(
        path.resolve(root),
        path.resolve(candidate),
    );

    return (
        relative !== '' &&
        relative !== '..' &&
        !relative.startsWith(`..${path.sep}`) &&
        !path.isAbsolute(relative)
    );
}

export function validateStorageKey(value) {
    if (
        typeof value !== 'string' ||
        value.length === 0 ||
        value.length > 1024 ||
        value.includes('\\') ||
        value.includes('\0')
    ) {
        throw new TypeError('Invalid storage key.');
    }

    const segments = value.split('/');

    for (const segment of segments) {
        if (
            !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(segment) ||
            segment.length > 180 ||
            segment.endsWith('.') ||
            /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i
                .test(segment)
        ) {
            throw new TypeError('Unsafe storage key segment.');
        }
    }

    return value;
}

export function resolveStoragePath(root, storageKey) {
    if (
        typeof root !== 'string' ||
        !path.isAbsolute(root)
    ) {
        throw new TypeError('Absolute storage root required.');
    }

    const key = validateStorageKey(storageKey);

    const resolved = path.resolve(
        root,
        ...key.split('/'),
    );

    if (!isPathInside(root, resolved)) {
        throw new Error('Storage path escapes configured root.');
    }

    return resolved;
}

export function joinStorageKey(...segments) {
    if (
        segments.length === 0 ||
        segments.some(
            (segment) => typeof segment !== 'string',
        )
    ) {
        throw new TypeError('Invalid storage key segments.');
    }

    return validateStorageKey(segments.join('/'));
}
