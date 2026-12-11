import { Router } from 'express';

import {
    requireAdministrator,
} from '../../middleware/authentication.middleware.js';

import {
    requirePermission,
} from '../../middleware/authorization.middleware.js';

import {
    requireFullyAuthenticated,
} from '../auth/session.service.js';

import {
    requireCsrf,
} from '../../middleware/csrf.middleware.js';

import {
    requireMultipart,
} from '../../middleware/content-type.middleware.js';

import {
    createUploadMiddleware,
    IMAGE_MIME_TYPES,
} from '../../middleware/upload.middleware.js';

import {
    sendCreated,
    sendPaginated,
} from '../../utils/response.utils.js';

import {
    validateMediaUpload,
    validateMediaPublicId,
    validateMediaList,
} from './media.validation.js';

import {
    listMedia,
} from './media.repository.js';

import {
    uploadManagedMedia,
    getManagedMedia,
} from './media.service.js';

export function createAdminMediaRouter() {
    const router = Router();

    router.use(
        requireAdministrator,
        requireFullyAuthenticated,
        requireCsrf,
    );

    router.get(
        '/',
        requirePermission('media', 'read'),
        async (req, res) => {
            const query = validateMediaList(
                req.query,
            );

            const result = await listMedia(query);

            return sendPaginated(
                res,
                result.items,
                {
                    page: query.page,
                    limit: query.limit,
                    total: result.total,
                    totalPages: Math.ceil(
                        result.total / query.limit,
                    ),
                },
            );
        },
    );

    router.post(
        '/',
        requirePermission('media', 'create'),
        requireMultipart,
        ...createUploadMiddleware({
            fieldName: 'file',
            maxFiles: 1,
            allowedMimeTypes: IMAGE_MIME_TYPES,
        }),
        async (req, res) => {
            const input = validateMediaUpload(
                req.body,
            );

            const media = await uploadManagedMedia(
                req.validatedFiles[0],
                input,
                req.auth,
            );

            return sendCreated(res, media);
        },
    );

    router.get(
        '/:publicId/file',
        requirePermission('media', 'read'),
        async (req, res) => {
            const publicId =
                validateMediaPublicId(
                    req.params.publicId,
                );

            const media = await getManagedMedia(
                publicId,
                req.auth,
            );

            res.set({
                'Content-Type': media.mimeType,
                'X-Content-Type-Options': 'nosniff',
                'Cache-Control': 'private, no-store',
            });

            return res.send(media.buffer);
        },
    );

    return router;
}