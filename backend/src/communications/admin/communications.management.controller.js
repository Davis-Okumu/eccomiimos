import {
    createCommunicationsManagementService,
} from './communications.management.service.js';

import {
    createRequestAuditContext,
} from '../../modules/audit/audit.context.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    sendSuccess,
} from '../../utils/response.utils.js';

function resolveAdministratorContext(req) {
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

    const auditContext = createRequestAuditContext(req);

    if (auditContext.actorType !== 'admin') {
        throw new AuthorizationError();
    }

    return {
        auth,
        auditContext,
    };
}

function paginationInput(query) {
    return {
        limit: query.limit ?? 25,
        beforePublicId: query.beforePublicId ?? null,
        status: query.status ?? null,
    };
}

function assertManagementResult(result) {
    if (
        !result ||
        typeof result !== 'object' ||
        result.deliveryAuthorized === true
    ) {
        throw new Error(
            'Invalid communications management result.',
        );
    }

    return result;
}

export function createCommunicationsManagementControllers({
    secret,
    encryptionKey,
}) {
    const management =
        createCommunicationsManagementService({
            secret,
            encryptionKey,
        });

    async function listSubscribers(req, res) {
        const { auth, auditContext } =
            resolveAdministratorContext(req);

        const result = await management.newsletter.list(
            paginationInput(req.validated.query),
            auth,
            auditContext,
        );

        return sendSuccess(
            res,
            assertManagementResult(result),
        );
    }

    async function inspectSubscriber(req, res) {
        const { auth, auditContext } =
            resolveAdministratorContext(req);

        const result = await management.newsletter.inspect(
            req.validated.params.publicId,
            auth,
            auditContext,
        );

        return sendSuccess(
            res,
            assertManagementResult(result),
        );
    }

    async function newsletterStatistics(req, res) {
        const { auth, auditContext } =
            resolveAdministratorContext(req);

        const result =
            await management.newsletter.statistics(
                auth,
                auditContext,
            );

        return sendSuccess(
            res,
            assertManagementResult(result),
        );
    }

    async function listCampaigns(req, res) {
        const { auth, auditContext } =
            resolveAdministratorContext(req);

        const result = await management.campaigns.list(
            paginationInput(req.validated.query),
            auth,
            auditContext,
        );

        return sendSuccess(
            res,
            assertManagementResult(result),
        );
    }

    async function createCampaign(req, res) {
        const { auth, auditContext } =
            resolveAdministratorContext(req);

        const result =
            await management.campaigns.createDraft(
                req.validated.body,
                auth,
                auditContext,
            );

        return sendSuccess(
            res,
            assertManagementResult(result),
            { statusCode: 201 },
        );
    }

    async function editCampaign(req, res) {
        const { auth, auditContext } =
            resolveAdministratorContext(req);

        const result =
            await management.campaigns.editDraft(
                req.validated.params.publicId,
                req.validated.body,
                auth,
                auditContext,
            );

        return sendSuccess(
            res,
            assertManagementResult(result),
        );
    }

    async function scheduleCampaign(req, res) {
        const { auth, auditContext } =
            resolveAdministratorContext(req);

        const result =
            await management.campaigns.schedule(
                req.validated.params.publicId,
                req.validated.body.scheduledAt,
                auth,
                auditContext,
            );

        return sendSuccess(
            res,
            assertManagementResult(result),
        );
    }

    async function cancelCampaign(req, res) {
        const { auth, auditContext } =
            resolveAdministratorContext(req);

        const result =
            await management.campaigns.cancel(
                req.validated.params.publicId,
                auth,
                auditContext,
            );

        return sendSuccess(
            res,
            assertManagementResult(result),
        );
    }

    async function campaignStatistics(req, res) {
        const { auth, auditContext } =
            resolveAdministratorContext(req);

        const result =
            await management.campaigns.statistics(
                req.validated.params.publicId,
                auth,
                auditContext,
            );

        return sendSuccess(
            res,
            assertManagementResult(result),
        );
    }

    return Object.freeze({
        listSubscribers,
        inspectSubscriber,
        newsletterStatistics,
        listCampaigns,
        createCampaign,
        editCampaign,
        scheduleCampaign,
        cancelCampaign,
        campaignStatistics,
    });
}
