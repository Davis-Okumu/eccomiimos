import {
    requestAdministratorPasswordReset,
    resendAdministratorPasswordReset,
    confirmAdministratorPasswordReset,
} from './password-reset.service.js';

import {
    changeAdministratorPassword,
} from './password-change.service.js';

import {
    getRequestAuthentication,
} from '../auth-http.utils.js';

import {
    preventAuthenticationCaching,
} from '../auth-http-session.utils.js';

import {
    clearSessionCookie,
} from '../../../utils/session-cookie.utils.js';

import {
    sendSuccess,
    sendAccepted,
} from '../../../utils/response.utils.js';

const ACTOR_TYPE = 'admin';

const RECOVERY_RESPONSE = Object.freeze({
    accepted: true,

    message:
        'If an eligible account exists, password reset instructions will be sent.',
});

/**
 * Build public recovery request metadata.
 *
 * Express resolves req.ip according to the configured
 * trusted proxy policy. Client-supplied body metadata
 * is not accepted.
 */
function getRecoveryContext(req, res) {
    preventAuthenticationCaching(res);

    return {
        ipAddress: req.ip ?? null,
        requestId: req.id ?? null,
    };
}

/**
 * Build authenticated password change context.
 *
 * The actor and account identity are derived from the
 * authenticated session rather than the request body.
 */
function getPasswordChangeContext(req, res) {
    preventAuthenticationCaching(res);

    return {
        auth: getRequestAuthentication(
            req,
            ACTOR_TYPE,
        ),

        requestId: req.id ?? null,
    };
}

/**
 * Return the same public recovery response regardless
 * of account existence, eligibility or delivery status.
 *
 * Account-specific timing and operational failures are
 * handled by the shared password recovery service.
 */
function sendRecoveryAcceptedResponse(res) {
    preventAuthenticationCaching(res);

    return sendAccepted(res, {
        accepted: RECOVERY_RESPONSE.accepted,
        message: RECOVERY_RESPONSE.message,
    });
}

/**
 * Request password recovery instructions.
 */
export async function requestPasswordResetController(
    req,
    res,
) {
    const context = getRecoveryContext(req, res);

    const { email } = req.validated.body;

    await requestAdministratorPasswordReset({
        ...context,
        email,
    });

    return sendRecoveryAcceptedResponse(res);
}

/**
 * Resend password recovery instructions.
 *
 * The shared service preserves account-level request
 * limits, cooldowns and generic response protection.
 */
export async function resendPasswordResetController(
    req,
    res,
) {
    const context = getRecoveryContext(req, res);

    const { email } = req.validated.body;

    await resendAdministratorPasswordReset({
        ...context,
        email,
    });

    return sendRecoveryAcceptedResponse(res);
}

/**
 * Confirm password recovery.
 *
 * The validated HTTP password field is mapped to the
 * service's newPassword argument.
 *
 * Successful recovery invalidates existing sessions.
 * It does not automatically authenticate the caller
 * or remove the account's MFA configuration.
 */
export async function confirmPasswordResetController(
    req,
    res,
) {
    const context = getRecoveryContext(req, res);

    const {
        token,
        password,
    } = req.validated.body;

    const result = await confirmAdministratorPasswordReset({
        ...context,
        token,
        newPassword: password,
    });

    if (
        result?.passwordReset !== true ||
        result.reauthenticationRequired !== true
    ) {
        throw new TypeError(
            'Invalid password recovery result.',
        );
    }

    clearSessionCookie(
        res,
        ACTOR_TYPE,
    );

    return sendSuccess(res, {
        passwordReset: true,
        reauthenticationRequired: true,
    });
}

/**
 * Change the authenticated account's password.
 *
 * Current password verification, password history,
 * account locking and applicable fresh MFA proof are
 * enforced by the existing password change service.
 */
export async function changePasswordController(
    req,
    res,
) {
    const context = getPasswordChangeContext(
        req,
        res,
    );

    const {
        currentPassword,
        newPassword,
        code = null,
    } = req.validated.body;

    const result = await changeAdministratorPassword({
        ...context,
        currentPassword,
        newPassword,
        code,
    });

    if (
        result?.passwordChanged !== true ||
        result.reauthenticationRequired !== true
    ) {
        throw new TypeError(
            'Invalid password change result.',
        );
    }

    clearSessionCookie(
        res,
        ACTOR_TYPE,
    );

    return sendSuccess(res, {
        passwordChanged: true,
        reauthenticationRequired: true,
    });
}