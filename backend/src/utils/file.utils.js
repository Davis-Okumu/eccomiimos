import path from 'node:path';

import {
    fileTypeFromBuffer,
} from 'file-type';

export function sanitizeFilename(value) {
    if (typeof value !== 'string') {
        throw new TypeError('Filename must be a string.');
    }

    const basename = path.win32.basename(
        path.posix.basename(value),
    );

    const normalized = basename
        .normalize('NFKC')
        .replace(/[^A-Za-z0-9._-]/g, '_')
        .replace(/^[. ]+|[. ]+$/g, '')
        .slice(0, 180)
        .replace(/[. ]+$/g, '');

    if (
        !normalized ||
        /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i
            .test(normalized)
    ) {
        return 'file';
    }

    return normalized;
}

export function getFileExtension(filename) {
    return path.extname(
        sanitizeFilename(filename),
    ).toLowerCase();
}

export function validateFileSize(size, maximumBytes) {
    if (
        !Number.isSafeInteger(size) ||
        size < 1 ||
        !Number.isSafeInteger(maximumBytes) ||
        maximumBytes < 1
    ) {
        throw new RangeError('Invalid file size.');
    }

    if (size > maximumBytes) {
        throw new RangeError('File exceeds maximum allowed size.');
    }

    return size;
}

export async function detectFileType(buffer) {
    if (
        !Buffer.isBuffer(buffer) ||
        buffer.length === 0
    ) {
        throw new TypeError('A non-empty file buffer is required.');
    }

    return (await fileTypeFromBuffer(buffer)) ?? null;
}

export async function validateFileBuffer(
    buffer,
    {
        allowedMimeTypes,
        maximumBytes,
    },
) {
    if (!Buffer.isBuffer(buffer)) {
        throw new TypeError('File must be a Buffer.');
    }

    validateFileSize(buffer.length, maximumBytes);

    if (
        !Array.isArray(allowedMimeTypes) ||
        allowedMimeTypes.length === 0
    ) {
        throw new TypeError('Allowed MIME types are required.');
    }

    const detected = await detectFileType(buffer);

    if (
        !detected ||
        !allowedMimeTypes.includes(detected.mime)
    ) {
        throw new TypeError('Unsupported or unrecognized file type.');
    }

    return {
        size: buffer.length,
        mimeType: detected.mime,
        extension: detected.ext,
    };
}
