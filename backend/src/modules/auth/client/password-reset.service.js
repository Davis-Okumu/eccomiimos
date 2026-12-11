import {
    requestPasswordReset,
    resendPasswordReset,
    confirmPasswordReset,
} from '../password-reset.service.js';

const ACTOR_TYPE = 'client';

/**
 * Request customer password recovery.
 */
export function requestCustomerPasswordReset({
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
 * Resend customer recovery instructions.
 */
export function resendCustomerPasswordReset({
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
 * Complete customer password recovery.
 */
export function confirmCustomerPasswordReset({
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
