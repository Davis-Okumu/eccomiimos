import {
    createCommunicationConsentService,
} from './consent.service.js';

import {
    createRequestAuditContext,
} from '../../modules/audit/audit.context.js';

import {
    listOwnNotificationPreferences,
    updateOwnNotificationPreference,
} from '../../modules/notifications/preferences.service.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    sendSuccess,
} from '../../utils/response.utils.js';

function requireOwnAccount(req, actorType) {
    const auth = req.auth;

    if (
        !auth ||
        auth.actorType !== actorType ||
        !auth.actorId ||
        !auth.sessionId ||
        auth.mustChangePassword !== false ||
        (
            auth.mfaRequired === true &&
            auth.mfaVerified !== true
        )
    ) {
        throw new AuthorizationError();
    }

    return auth;
}

function createOwnAuditContext(req, actorType) {
    const context = createRequestAuditContext(req);

    if (context.actorType !== actorType) {
        throw new AuthorizationError();
    }

    return context;
}

export function createAccountConsentControllers({
    secret,
    actorType,
}) {
    if (!['admin', 'client'].includes(actorType)) {
        throw new TypeError(
            'Unsupported consent interface.',
        );
    }

    const consent = createCommunicationConsentService({
        secret,
    });

    async function inspectConsent(req, res) {
        const auth = requireOwnAccount(req, actorType);

        const result = await consent.prepareAccountConsent(
            req.validated.query,
            auth,
        );

        return sendSuccess(res, result);
    }

    async function recordConsent(req, res) {
        const auth = requireOwnAccount(req, actorType);

        const auditContext = createOwnAuditContext(
            req,
            actorType,
        );

        const result = await consent.recordAccountConsent(
            req.validated.body,
            auth,
            auditContext,
        );

        return sendSuccess(res, result);
    }

    async function withdrawConsent(req, res) {
        const auth = requireOwnAccount(req, actorType);

        const auditContext = createOwnAuditContext(
            req,
            actorType,
        );

        const result = await consent.withdrawAccountConsent(
            {
                channel: req.validated.body.channel,
                purpose: req.validated.body.purpose,
            },
            auth,
            auditContext,
        );

        return sendSuccess(res, result);
    }

    async function listPreferences(req, res) {
        const auth = requireOwnAccount(req, actorType);

        const result = await listOwnNotificationPreferences({
            auth,
        });

        return sendSuccess(res, result);
    }

    async function updateInAppPreference(req, res) {
        const auth = requireOwnAccount(req, actorType);

        const {
            notificationType,
            channel,
            enabled,
        } = req.validated.body;

        // Defense in depth: external communication consent
        // must never pass through the legacy preference API.
        if (channel !== 'in_app') {
            throw new AuthorizationError();
        }

        const result = await updateOwnNotificationPreference({
            auth,
            notificationType,
            channel,
            enabled,
        });

        return sendSuccess(res, result);
    }

    return Object.freeze({
        inspectConsent,
        recordConsent,
        withdrawConsent,
        listPreferences,
        updateInAppPreference,
    });
}
