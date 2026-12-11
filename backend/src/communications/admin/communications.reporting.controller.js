import {
    createCommunicationsReportingService,
} from './communications.reporting.service.js';

import {
    createRequestAuditContext,
} from '../../modules/audit/audit.context.js';

import {
    sendSuccess,
} from '../../utils/response.utils.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    NotFoundError,
} from '../../errors/not-found.error.js';

function resolveContext(req) {
    const auth = req.auth;

    if (
        !auth ||
        auth.actorType !== 'admin' ||
        !auth.actorId ||
        !auth.sessionId ||
        auth.mustChangePassword !== false ||
        auth.mfaVerified !== true
    ) {
        throw new AuthorizationError();
    }

    return {
        auth,
        auditContext: createRequestAuditContext(req),
    };
}

function requireRecord(result) {
    if (result === null) {
        throw new NotFoundError();
    }

    return result;
}

export function createCommunicationsReportingControllers(
    adapters,
) {
    const service =
        createCommunicationsReportingService(adapters);

    async function listTemplates(req, res) {
        const { auth, auditContext } =
            resolveContext(req);

        const result = await service.listTemplates(
            req.validated.query,
            auth,
            auditContext,
        );

        return sendSuccess(res, result);
    }

    async function inspectTemplate(req, res) {
        const { auth, auditContext } =
            resolveContext(req);

        const result = await service.inspectTemplate(
            req.validated.params.publicId,
            auth,
            auditContext,
        );

        return sendSuccess(
            res,
            requireRecord(result),
        );
    }

    async function listMessages(req, res) {
        const { auth, auditContext } =
            resolveContext(req);

        const result = await service.listMessages(
            req.validated.query,
            auth,
            auditContext,
        );

        return sendSuccess(res, result);
    }

    async function inspectMessage(req, res) {
        const { auth, auditContext } =
            resolveContext(req);

        const result = await service.inspectMessage(
            req.validated.params.publicId,
            auth,
            auditContext,
        );

        return sendSuccess(
            res,
            requireRecord(result),
        );
    }

    async function statistics(req, res) {
        const { auth, auditContext } =
            resolveContext(req);

        const result = await service.statistics(
            req.validated.query,
            auth,
            auditContext,
        );

        return sendSuccess(res, result);
    }

    return Object.freeze({
        listTemplates,
        inspectTemplate,
        listMessages,
        inspectMessage,
        statistics,
    });
}
