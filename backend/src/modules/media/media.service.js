import {
    randomUUID,
    createHash,
} from 'node:crypto';

import sharp from 'sharp';

import {
    withTransaction,
} from '../../database/index.js';

import {
    AuthorizationError,
    BadRequestError,
    NotFoundError,
} from '../../errors/index.js';

import {
    recordAuditEvent,
} from '../audit/audit.service.js';

import {
    insertMedia,
    findPublicMediaFile,
    findManagedMediaFile,
} from './media.repository.js';

import {
    writeMediaFile,
    readMediaFile,
    removeMediaFile,
} from './media.storage.js';

const formats = Object.freeze({
    'image/jpeg': {
        extension: 'jpg',
        format: 'jpeg',
    },
    'image/png': {
        extension: 'png',
        format: 'png',
    },
    'image/webp': {
        extension: 'webp',
        format: 'webp',
    },
});

export async function uploadManagedMedia(
    file,
    input,
    auth,
) {
    if (
        auth?.actorType !== 'admin' ||
        !auth.actorId
    ) {
        throw new AuthorizationError();
    }

    if (
        !file ||
        !Buffer.isBuffer(file.buffer) ||
        !Object.hasOwn(formats, file.mimeType)
    ) {
        throw new BadRequestError();
    }

    const format = formats[file.mimeType];

    let image;

    try {
        image = await sharp(file.buffer, {
            limitInputPixels: 25000000,
            failOn: 'error',
        })
            .rotate()
            .resize({
                width: 2400,
                height: 2400,
                fit: 'inside',
                withoutEnlargement: true,
            })
            .toFormat(format.format)
            .toBuffer({
                resolveWithObject: true,
            });
    } catch {
        throw new BadRequestError(
            'Invalid or unsupported image.',
        );
    }

    const publicId = randomUUID();

    const storageKey =
        `${publicId}.${format.extension}`;

    const checksum = createHash('sha256')
        .update(image.data)
        .digest('hex');

    await writeMediaFile(
        storageKey,
        image.data,
    );

    try {
        return await withTransaction(
            async (connection) => {
                const media = await insertMedia({
                    publicId,
                    administratorId: auth.actorId,
                    storageKey,
                    originalFilename:
                        file.originalName,
                    mimeType: file.mimeType,
                    sizeBytes: image.data.length,
                    checksum,
                    width: image.info.width,
                    height: image.info.height,
                    altText: input.altText,
                    caption: input.caption,
                    visibility: input.visibility,
                }, connection);

                await recordAuditEvent({
                    auth,
                    action: 'create',
                    resourceType: 'media',
                    resourceId: publicId,
                    outcome: 'success',
                    severity: 'info',
                }, connection);

                return media;
            },
        );
    } catch (error) {
        // Preserve the file if the transaction outcome
        // is uncertain. Reconcile orphaned files later.
        throw error;
    }
}

async function loadMedia(row) {
    if (!row) {
        throw new NotFoundError();
    }

    try {
        return {
            mimeType: row.mimeType,
            buffer: await readMediaFile(
                row.storageKey,
            ),
        };
    } catch (error) {
        if (error.code === 'ENOENT') {
            throw new NotFoundError();
        }

        throw error;
    }
}

export async function getPublicMedia(publicId) {
    return loadMedia(
        await findPublicMediaFile(publicId),
    );
}

export async function getManagedMedia(
    publicId,
    auth,
) {
    if (
        auth?.actorType !== 'admin' ||
        !auth.actorId
    ) {
        throw new AuthorizationError();
    }

    return loadMedia(
        await findManagedMediaFile(publicId),
    );
}