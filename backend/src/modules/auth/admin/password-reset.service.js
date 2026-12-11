import {
    requestPasswordReset,
    resendPasswordReset,
    confirmPasswordReset,
} from '../password-reset.service.js';

const ACTOR_TYPE = 'admin';

/**
 * Request administrator password recovery.
 */
export function requestAdministratorPasswordReset({
    email,
    ipAddress = null,
    requestId = null,
}) {
    return requestPasswordReset({
        actorType: ACTOR_TYPE,
        email,
        ipAddress,
        requestId,
    });
}

/**
 * Resend administrator recovery instructions.
 */
export function resendAdministratorPasswordReset({
    email,
    ipAddress = null,
    requestId = null,
}) {
    return resendPasswordReset({
        actorType: ACTOR_TYPE,
        email,
        ipAddress,
        requestId,
    });
}

/**
 * Complete administrator password recovery.
 */
export function confirmAdministratorPasswordReset({
    token,
    newPassword,
    ipAddress = null,
    requestId = null,
}) {
    return confirmPasswordReset({
        actorType: ACTOR_TYPE,
        token,
        newPassword,
        ipAddress,
        requestId,
    });
}
