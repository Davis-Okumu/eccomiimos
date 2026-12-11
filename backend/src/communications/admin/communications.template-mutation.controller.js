import {
    AuthenticationError,
} from '../../errors/authentication.error.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    createRequestAuditContext,
    assertAuditContext,
} from '../../modules/audit/audit.context.js';

import {
    inspectTemplateMutationReadiness,
} from './communications.template-mutation.readiness.js';

import {
    getComposedTemplateMutationService,
} from './communications.template-mutation.composition.js';

import {
    parseTemplateCreationRequest,
    parseTemplateUpdateRequest,
    parseTemplateActivationRequest,
} from './communications.template-mutation.http-validation.js';

function assertAdministrator(req) {
    const auth = req.auth;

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

function getTrustedContext(req) {
    const auth = assertAdministrator(req);

    const auditContext = assertAuditContext(
        createRequestAuditContext(req),
    );

    return Object.freeze({
        auth,
        auditContext,
    });
}

function projectTemplate(template) {
    if (
        !template ||
        typeof template.publicId !== 'string' ||
        typeof template.active !== 'boolean'
    ) {
        throw new Error(
            'Invalid template mutation response.',
        );
    }

    return Object.freeze({
        publicId: template.publicId,
        code: template.code,
        channel: template.channel,
        locale: template.locale,
        subjectTemplate: template.subjectTemplate,
        bodyTemplate: template.bodyTemplate,
        active: template.active,
        createdAt: template.createdAt,
        updatedAt: template.updatedAt,
    });
}

function unavailable(res) {
    return res.status(503).json({
        success: false,
        error: {
            code: 'TEMPLATE_MUTATION_UNAVAILABLE',
            message: 'Template mutation is unavailable.',
        },
    });
}

function sendOutcome(res, outcome, status = 200) {
    if (
        outcome?.success === false &&
        outcome.reason === 'credential_verification_failed'
    ) {
        return res.status(403).json({
            success: false,
            error: {
                code: 'CREDENTIAL_VERIFICATION_FAILED',
                message: 'Credential verification failed.',
            },
        });
    }

    if (
        outcome?.success !== true ||
        typeof outcome.changed !== 'boolean'
    ) {
        throw new Error(
            'Invalid template mutation outcome.',
        );
    }

    return res.status(status).json({
        success: true,
        data: {
            changed: outcome.changed,
            template: projectTemplate(outcome.template),
        },
    });
}

export function templateMutationReadinessController(req, res) {
    assertAdministrator(req);

    const readiness = inspectTemplateMutationReadiness();

    return res.status(200).json({
        success: true,
        data: readiness,
    });
}

export async function createTemplateController(req, res) {
    const readiness = inspectTemplateMutationReadiness();

    if (readiness.httpReady !== true) {
        return unavailable(res);
    }

    const context = getTrustedContext(req);

    const request = parseTemplateCreationRequest(req.body);

    const service = getComposedTemplateMutationService();

    const outcome = await service.createTemplate({
        ...request,
        ...context,
    });

    return sendOutcome(res, outcome, 201);
}

export async function updateTemplateController(req, res) {
    const readiness = inspectTemplateMutationReadiness();

    if (readiness.httpReady !== true) {
        return unavailable(res);
    }

    const context = getTrustedContext(req);

    const request = parseTemplateUpdateRequest(
        req.body,
        req.params,
    );

    const service = getComposedTemplateMutationService();

    const outcome = await service.updateTemplate({
        ...request,
        ...context,
    });

    return sendOutcome(res, outcome);
}

async function changeActivation(req, res, active) {
    const readiness = inspectTemplateMutationReadiness();

    if (readiness.httpReady !== true) {
        return unavailable(res);
    }

    const context = getTrustedContext(req);

    const request = parseTemplateActivationRequest(
        req.body,
        req.params,
        active,
    );

    const service = getComposedTemplateMutationService();

    const outcome = await service.setTemplateActivation({
        ...request,
        ...context,
    });

    return sendOutcome(res, outcome);
}

export async function activateTemplateController(req, res) {
    return changeActivation(req, res, true);
}

export async function deactivateTemplateController(req, res) {
    return changeActivation(req, res, false);
}

export const TEMPLATE_MUTATION_CONTROLLER_CAPABILITIES =
    Object.freeze({
        readinessInspectionPrepared: true,
        creationPrepared: true,
        updatePrepared: true,
        activationPrepared: true,
        deactivationPrepared: true,
        trustedAuditContextConstruction: true,
        explicitResponseProjection: true,
        credentialFailureResponsePrepared: true,
        credentialsReturned: false,
        deliveryAuthorized: false,
        runtimeVerified: false,
    });
