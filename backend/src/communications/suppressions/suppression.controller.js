import {
    createSuppressionManagementService,
} from './suppression.management.service.js';

import {
    createRequestAuditContext,
} from '../../modules/audit/audit.context.js';

import {
    sendSuccess,
} from '../../utils/response.utils.js';

import {
    AuthenticationError,
} from '../../errors/authentication.error.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

function requireAdministrator(request) {
    const auth = request.auth;

    if (!auth?.actorId || !auth?.sessionId) {
        throw new AuthenticationError();
    }

    if (
        auth.actorType !== 'admin' ||
        auth.mustChangePassword !== false ||
        auth.mfaVerified !== true
    ) {
        throw new AuthorizationError();
    }

    return auth;
}

function requireResult(result) {
    if (
        !result ||
        typeof result !== 'object' ||
        Array.isArray(result) ||
        result.deliveryAuthorized === true
    ) {
        throw new Error(
            'Invalid suppression management result.',
        );
    }

    return result;
}

export function createSuppressionControllers({ secret }) {
    const service = createSuppressionManagementService({
        secret,
    });

    async function inspect(req, res) {
        const auth = requireAdministrator(req);
        const auditContext = createRequestAuditContext(req);

        const result = await service.inspectSuppression(
            req.validated.params,
            auth,
            auditContext,
        );

        return sendSuccess(
            res,
            requireResult(result),
        );
    }

    async function history(req, res) {
        const auth = requireAdministrator(req);
        const auditContext = createRequestAuditContext(req);

        const result = await service.getSuppressionHistory(
            {
                ...req.validated.params,
                ...req.validated.query,
            },
            auth,
            auditContext,
        );

        return sendSuccess(
            res,
            requireResult(result),
        );
    }

    async function assertSuppression(req, res) {
        const auth = requireAdministrator(req);
        const auditContext = createRequestAuditContext(req);

        const result =
            await service.assertAdministrativeSuppression(
                req.validated.body,
                auth,
                auditContext,
            );

        return sendSuccess(
            res,
            requireResult(result),
        );
    }

    async function release(req, res) {
        const auth = requireAdministrator(req);
        const auditContext = createRequestAuditContext(req);

        const result =
            await service.releaseAdministrativeSuppression(
                {
                    ...req.validated.params,
                    ...req.validated.body,
                },
                auth,
                auditContext,
            );

        return sendSuccess(
            res,
            requireResult(result),
        );
    }

    return Object.freeze({
        inspect,
        history,
        assertSuppression,
        release,
    });
}