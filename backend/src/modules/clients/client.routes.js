import { Router } from 'express';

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
} from '../../middleware/content-type.middleware.js';

import {
    ValidationError,
} from '../../errors/index.js';

import {
    sendSuccess,
    sendCreated,
    sendPaginated,
} from '../../utils/response.utils.js';

import {
    directoryQuerySchema,
    directoryParamsSchema,
    createClientSchema,
} from './client.validation.js';

import {
    listClients,
} from './client.repository.js';

import {
    createManagedClient,
    getManagedClient,
    getOwnClient,
} from './client.service.js';

function parse(schema, input) {
    const result = schema.safeParse(input);

    if (!result.success) {
        throw new ValidationError(
            result.error.issues.map((issue) => ({
                field: issue.path.join('.'),
                code: 'INVALID_VALUE',
            })),
        );
    }

    return result.data;
}

import {
    updateAccountProfile,
    updateClientStatus,
} from './account-management.service.js';

import {
    validateClientUpdate,
    validateClientStatus,
} from './account-management.validation.js';

export function createAdminClientsRouter() {
    const router = Router();

    router.use(
        requireAdministrator,
        requireFullyAuthenticated,
        requireCsrf,
    );

    router.get(
        '/',
        requirePermission('clients', 'read'),
        async (req, res) => {
            const query = parse(
                directoryQuerySchema,
                req.query,
            );

            const result = await listClients({
                ...query,
                offset: (query.page - 1) * query.limit,
            });

            return sendPaginated(res, result.items, {
                page: query.page,
                limit: query.limit,
                total: result.total,
                totalPages: Math.ceil(
                    result.total / query.limit,
                ),
            });
        },
    );

    router.get(
        '/:publicId',
        requirePermission('clients', 'read'),
        async (req, res) => {
            const { publicId } = parse(
                directoryParamsSchema,
                req.params,
            );

            return sendSuccess(
                res,
                await getManagedClient(publicId),
            );
        },
    );

    router.post(
        '/',
        requirePermission('clients', 'create'),
        requireJson,
        async (req, res) => {
            const input = parse(
                createClientSchema,
                req.body,
            );

            return sendCreated(
                res,
                await createManagedClient(input, req.auth),
            );
        },
    );

    router.patch(
        '/:publicId',
        requirePermission('clients', 'update'),
        requireJson,
        async (req, res) => {
            const { publicId } = parse(
                directoryParamsSchema,
                req.params,
            );

            const result = await updateAccountProfile({
                actorType: 'client',
                publicId,
                input: validateClientUpdate(req.body),
                auth: req.auth,
            });

            return sendSuccess(res, result);
        },
    );

    router.patch(
        '/:publicId/status',
        requirePermission('clients', 'update'),
        requireJson,
        async (req, res) => {
            const { publicId } = parse(
                directoryParamsSchema,
                req.params,
            );

            const { status } =
                validateClientStatus(req.body);

            const result = await updateClientStatus({
                publicId,
                status,
                auth: req.auth,
            });

            return sendSuccess(res, result);
        },
    );

    return router;
}

export function createClientProfileRouter() {
    const router = Router();

    router.use(
        requireClient,
        requireFullyAuthenticated,
        requireCsrf,
    );

    router.get('/', async (req, res) => {
        return sendSuccess(
            res,
            await getOwnClient(req.auth),
        );
    });

    router.patch(
        '/',
        requireJson,
        async (req, res) => {
            const result = await updateAccountProfile({
                actorType: 'client',
                publicId: req.auth.actorPublicId,
                input: validateClientUpdate(req.body),
                auth: req.auth,
                selfService: true,
            });

            return sendSuccess(res, result);
        },
    );

    return router;
}
