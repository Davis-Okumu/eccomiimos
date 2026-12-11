import {
    getDocumentRelationships,
    modifyDocumentRelationship,
} from './document-relationship.service.js';

import {
    documentRelationshipsQuerySchema,
    modifyDocumentRelationshipSchema,
} from './document-relationship.validation.js';

import { Router } from 'express';

import {
    config,
} from '../../config/env.js';

import {
    requireAdministrator,
    requireClient,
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
    requireJson,
    requireMultipart,
} from '../../middleware/content-type.middleware.js';

import {
    createUploadMiddleware,
} from '../../middleware/upload.middleware.js';

import {
    sendSuccess,
    sendCreated,
    sendPaginated,
} from '../../utils/response.utils.js';

import {
    sanitizeFilename,
} from '../../utils/file.utils.js';

import {
    parse,
    uuid,
    listSchema,
} from '../invoices/finance.shared.js';

import {
    uploadDocumentSchema,
    grantDocumentSchema,
    revokeDocumentSchema,
    editDocumentMetadataSchema,
    replaceDocumentVersionSchema,
    archiveDocumentSchema,
} from './document.validation.js';

import {
    editDocumentMetadata,
    replaceDocumentVersion,
    archiveDocument,
    getDocumentVersionHistory,
    getArchivedDocuments,
} from './document-lifecycle.service.js';

import {
    getDocuments,
    getDocument,
    uploadDocument,
    getDocumentGrants,
    grantAccess,
    revokeAccess,
    downloadDocument,
} from './document.service.js';

function addReadRoutes(router, administrator) {
    const guards = administrator
        ? [requirePermission('documents', 'read')]
        : [];

    router.get('/', ...guards, async (req, res) => {
        const result = await getDocuments(
            parse(listSchema, req.query),
            req.auth,
        );

        return sendPaginated(
            res,
            result.items,
            result.pagination,
        );
    });

    router.get(
        '/:publicId/download',
        ...guards,
        async (req, res) => {
            const file = await downloadDocument(
                parse(uuid, req.params.publicId),
                req.auth,
            );

            res.set({
                'Cache-Control': 'private, no-store',
                'X-Content-Type-Options': 'nosniff',
                'Content-Security-Policy': "default-src 'none'; sandbox",
            });

            res.attachment(
                sanitizeFilename(file.originalName),
            );

            res.type('application/pdf');

            return res.send(file.buffer);
        },
    );

    router.get(
        '/:publicId',
        ...guards,
        async (req, res) => sendSuccess(
            res,
            await getDocument(
                parse(uuid, req.params.publicId),
                req.auth,
            ),
        ),
    );
}

export function createAdminDocumentsRouter() {
    const router = Router();

    router.use(
        requireAdministrator,
        requireFullyAuthenticated,
        requireCsrf,
    );

    router.post(
        '/',
        requirePermission('documents', 'create'),
        requireMultipart,
        ...createUploadMiddleware({
            fieldName: 'file',
            maxFiles: 1,
            maxBytes: Math.min(
                config.storage.maxFileSizeBytes,
                10 * 1024 * 1024,
            ),
            allowedMimeTypes: ['application/pdf'],
        }),
        async (req, res) => sendCreated(
            res,
            await uploadDocument(
                parse(uploadDocumentSchema, req.body),
                req.validatedFiles[0],
                req.auth,
            ),
        ),
    );

    router.get(
        '/:publicId/access',
        requirePermission('documents', 'read'),
        async (req, res) => sendSuccess(
            res,
            await getDocumentGrants(
                parse(uuid, req.params.publicId),
                req.auth,
            ),
        ),
    );

    router.post(
        '/:publicId/access',
        requirePermission('documents', 'update'),
        requireJson,
        async (req, res) => sendSuccess(
            res,
            await grantAccess(
                parse(uuid, req.params.publicId),
                parse(grantDocumentSchema, req.body),
                req.auth,
            ),
        ),
    );

    router.post(
        '/:publicId/access/revoke',
        requirePermission('documents', 'update'),
        requireJson,
        async (req, res) => sendSuccess(
            res,
            await revokeAccess(
                parse(uuid, req.params.publicId),
                parse(revokeDocumentSchema, req.body),
                req.auth,
            ),
        ),
    );

    router.get(
        '/archived',
        requirePermission('documents', 'read'),
        async (req, res) => {
            const result = await getArchivedDocuments(
                parse(listSchema, req.query),
                req.auth,
            );

            return sendPaginated(
                res,
                result.items,
                result.pagination,
            );
        },
    );

    router.get(
        '/:publicId/versions',
        requirePermission('documents', 'read'),
        async (req, res) => sendSuccess(
            res,
            await getDocumentVersionHistory(
                parse(uuid, req.params.publicId),
                req.auth,
            ),
        ),
    );

    router.patch(
        '/:publicId',
        requirePermission('documents', 'update'),
        requireJson,
        async (req, res) => sendSuccess(
            res,
            await editDocumentMetadata(
                parse(uuid, req.params.publicId),
                parse(
                    editDocumentMetadataSchema,
                    req.body,
                ),
                req.auth,
            ),
        ),
    );

    router.post(
        '/:publicId/versions',
        requirePermission('documents', 'update'),
        requireMultipart,
        ...createUploadMiddleware({
            fieldName: 'file',
            maxFiles: 1,
            maxBytes: Math.min(
                config.storage.maxFileSizeBytes,
                10 * 1024 * 1024,
            ),
            allowedMimeTypes: ['application/pdf'],
        }),
        async (req, res) => sendCreated(
            res,
            await replaceDocumentVersion(
                parse(uuid, req.params.publicId),
                parse(
                    replaceDocumentVersionSchema,
                    req.body,
                ),
                req.validatedFiles[0],
                req.auth,
            ),
        ),
    );

    router.post(
        '/:publicId/archive',
        requirePermission('documents', 'archive'),
        requireJson,
        async (req, res) => sendSuccess(
            res,
            await archiveDocument(
                parse(uuid, req.params.publicId),
                parse(
                    archiveDocumentSchema,
                    req.body,
                ),
                req.auth,
            ),
        ),
    );

    router.get(
        '/:publicId/relationships',
        requirePermission('documents', 'read'),
        async (req, res) => {
            const result =
                await getDocumentRelationships(
                    parse(uuid, req.params.publicId),
                    parse(
                        documentRelationshipsQuerySchema,
                        req.query,
                    ),
                    req.auth,
                );

            return sendPaginated(
                res,
                result.items,
                result.pagination,
            );
        },
    );

    router.post(
        '/:publicId/relationships',
        requirePermission('documents', 'update'),
        requireJson,
        async (req, res) => sendSuccess(
            res,
            await modifyDocumentRelationship(
                parse(uuid, req.params.publicId),
                parse(
                    modifyDocumentRelationshipSchema,
                    req.body,
                ),
                req.auth,
            ),
        ),
    );

    addReadRoutes(router, true);

    return router;
}

export function createClientDocumentsRouter() {
    const router = Router();

    router.use(
        requireClient,
        requireFullyAuthenticated,
        requireCsrf,
    );

    addReadRoutes(router, false);

    return router;
}
