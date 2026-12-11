import multer from 'multer';

import { config } from '../config/env.js';

import {
    PayloadTooLargeError,
    UnsupportedMediaTypeError,
    BadRequestError,
} from '../errors/index.js';

import {
    detectFileType,
    sanitizeFilename,
} from '../utils/file.utils.js';

export const IMAGE_MIME_TYPES = Object.freeze([
    'image/jpeg',
    'image/png',
    'image/webp',
]);

export const DOCUMENT_MIME_TYPES = Object.freeze([
    'application/pdf',
    ...IMAGE_MIME_TYPES,
]);

const MEMORY_REQUEST_LIMIT = 32 * 1024 * 1024;

export function createUploadMiddleware({
    fieldName = 'file',
    maxFiles = 1,
    maxBytes = config.storage.maxFileSizeBytes,
    allowedMimeTypes = DOCUMENT_MIME_TYPES,
} = {}) {
    if (
        !Number.isSafeInteger(maxFiles) ||
        maxFiles < 1 ||
        maxFiles > config.storage.maxFiles ||
        !Number.isSafeInteger(maxBytes) ||
        maxBytes < 1 ||
        maxBytes > config.storage.maxFileSizeBytes ||
        maxFiles * maxBytes > MEMORY_REQUEST_LIMIT
    ) {
        throw new RangeError('Invalid buffered upload limits.');
    }

    const allowed = new Set(allowedMimeTypes);

    if (allowed.size === 0) {
        throw new TypeError('Upload MIME types are required.');
    }

    const parser = multer({
        storage: multer.memoryStorage(),

        limits: {
            fileSize: maxBytes,
            files: maxFiles,
            fields: 20,
            fieldSize: 65536,
            parts: maxFiles + 20,
            fieldNameSize: 100,
        },

        fileFilter(req, file, callback) {
            if (!allowed.has(file.mimetype)) {
                return callback(
                    new UnsupportedMediaTypeError(),
                );
            }

            callback(null, true);
        },
    }).array(fieldName, maxFiles);

    return [
        parser,

        async function verifyUploadedFiles(req, res, next) {
            try {
                if (!Array.isArray(req.files) || !req.files.length) {
                    throw new BadRequestError();
                }

                const verified = [];

                for (const file of req.files) {
                    if (
                        !Buffer.isBuffer(file.buffer) ||
                        file.buffer.length === 0
                    ) {
                        throw new BadRequestError();
                    }

                    if (file.buffer.length > maxBytes) {
                        throw new PayloadTooLargeError();
                    }

                    const detected = await detectFileType(
                        file.buffer,
                    );

                    if (
                        !detected ||
                        !allowed.has(detected.mime) ||
                        detected.mime !== file.mimetype
                    ) {
                        throw new UnsupportedMediaTypeError();
                    }

                    verified.push({
                        originalName: sanitizeFilename(
                            file.originalname,
                        ),
                        mimeType: detected.mime,
                        extension: detected.ext,
                        size: file.buffer.length,
                        buffer: file.buffer,
                    });
                }

                req.validatedFiles = verified;
                next();
            } catch (error) {
                delete req.files;
                delete req.validatedFiles;
                next(error);
            }
        },
    ];
}
