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
    ValidationError,
    NotFoundError,
} from '../../errors/index.js';

import {
    sendSuccess,
    sendPaginated,
} from '../../utils/response.utils.js';

import {
    directoryQuerySchema,
    directoryParamsSchema,
} from '../clients/client.validation.js';

import {
    listAdministrators,
    findAdministrator,
} from './administrator.repository.js';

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
    requireJson,
} from '../../middleware/content-type.middleware.js';

import {
    updateAccountProfile,
} from '../clients/account-management.service.js';

import {
    validateAdministratorUpdate,
} from '../clients/account-management.validation.js';

export function createAdministratorsRouter() {
    const router = Router();

    router.use(
        requireAdministrator,
        requireFullyAuthenticated,
        requireCsrf,
        requirePermission('administrators', 'read'),
    );

    router.get('/', async (req, res) => {
        const query = parse(directoryQuerySchema, req.query);

        const result = await listAdministrators({
            ...query,
            offset: (query.page - 1) * query.limit,
        });

        return sendPaginated(res, result.items, {
            page: query.page,
            limit: query.limit,
            total: result.total,
            totalPages: Math.ceil(result.total / query.limit),
        });
    });

    router.get('/:publicId', async (req, res) => {
        const { publicId } = parse(
            directoryParamsSchema,
            req.params,
        );

        const administrator =
            await findAdministrator(publicId);

        if (!administrator) {
            throw new NotFoundError();
        }

        return sendSuccess(res, administrator);
    });

    router.patch(
        '/:publicId',
        requirePermission('administrators', 'manage'),
        requireJson,
        async (req, res) => {
            const { publicId } = parse(
                directoryParamsSchema,
                req.params,
            );

            const input =
                validateAdministratorUpdate(req.body);

            const result = await updateAccountProfile({
                actorType: 'admin',
                publicId,
                input,
                auth: req.auth,
            });

            return sendSuccess(res, result);
        },
    );

    return router;
}
