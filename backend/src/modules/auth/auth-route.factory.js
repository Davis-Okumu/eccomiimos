import { Router } from 'express';

import {
    requireAuthentication,
} from '../../middleware/authentication.middleware.js';

import {
    requireTrustedOrigin,
} from '../../middleware/origin.middleware.js';

import {
    requireCsrf,
} from '../../middleware/csrf.middleware.js';

import {
    createRateLimiter,
    authenticationRateLimiter,
    sensitiveOperationRateLimiter,
} from '../../middleware/rate-limit.middleware.js';

import {
    validateRequest,
} from '../../middleware/validate-request.middleware.js';

import {
    requireJson,
} from '../../middleware/content-type.middleware.js';

import {
    asyncHandler,
} from '../../middleware/async-handler.js';

import {
    requireFullyAuthenticated,
} from './session.service.js';

import {
    loginSchema,
    sessionIdSchema,
} from './auth.validation.js';

import {
    mfaChallengeSchema as mfaChallengeSchema,
} from './auth-http.validation.js';

import {
    revokeAllSessionsSchema,
} from './session-revocation.validation.js';

import {
    beginEnrollmentSchema,
    confirmEnrollmentSchema,
    beginMfaReplacementSchema,
    confirmMfaReplacementSchema,
    disableMfaSchema,
    regenerateRecoveryCodesSchema,
} from './mfa-enrollment.validation.js';

import {
    requestEmailVerificationSchema,
    resendEmailVerificationSchema,
    confirmEmailVerificationSchema,
} from './verification.validation.js';

import {
    requestPasswordResetSchema,
    confirmPasswordResetSchema,
} from './password-reset.validation.js';

import {
    passwordChangeSchema,
} from './password-change.validation.js';

import {
    preventAuthenticationCaching,
} from './auth-http-session.utils.js';

export const AUTH_ROUTE_ACCESS = Object.freeze({
    PUBLIC: 'public',
    SESSION: 'session',
    FULL: 'full',
});

const ACCESS = AUTH_ROUTE_ACCESS;

function assertController(controller, operation) {
    if (typeof controller !== 'function') {
        throw new TypeError(
            `Missing authentication controller: ${operation}`,
        );
    }
}

export function createAuthenticationRouter({
    actorType,
    authenticateSession,
    controllers,
}) {
    if (!['admin', 'client'].includes(actorType)) {
        throw new TypeError(
            'Invalid authentication interface.',
        );
    }

    if (typeof authenticateSession !== 'function') {
        throw new TypeError(
            'Session authentication middleware required.',
        );
    }

    const router = Router();

    const origin = requireTrustedOrigin(actorType);

    const authenticated =
        requireAuthentication(actorType);

    const recoveryLimiter = createRateLimiter({
        windowMs: 15 * 60 * 1000,
        limit: 10,
    });

    const challengeLimiter = createRateLimiter({
        windowMs: 10 * 60 * 1000,
        limit: 15,
    });

    const csrfRecoveryLimiter = createRateLimiter({
        windowMs: 5 * 60 * 1000,
        limit: 30,
    });

    router.use((req, res, next) => {
        preventAuthenticationCaching(res);
        next();
    });

    /**
     * Every route declares its own security requirements.
     *
     * Authentication routes are mounted before the
     * private interface's global full-authentication
     * and CSRF middleware.
     */
    function register({
        method,
        path,
        access,
        controller,
        operation,
        limiter,
        body,
        params,
        csrf = true,
    }) {
        assertController(controller, operation);

        const middleware = [];

        const safeMethod =
            ['get', 'head', 'options'].includes(method);

        if (!safeMethod) {
            middleware.push(origin);
        }

        if (limiter) {
            middleware.push(limiter);
        }

        if (access !== ACCESS.PUBLIC) {
            middleware.push(
                authenticateSession,
                authenticated,
            );
        }

        if (access === ACCESS.FULL) {
            middleware.push(
                requireFullyAuthenticated,
            );
        }

        if (
            !safeMethod &&
            access !== ACCESS.PUBLIC &&
            csrf
        ) {
            middleware.push(requireCsrf);
        }

        if (body) {
            middleware.push(requireJson);
        }

        if (body || params) {
            middleware.push(
                validateRequest({
                    ...(body ? { body } : {}),
                    ...(params ? { params } : {}),
                }),
            );
        }

        middleware.push(
            asyncHandler(controller),
        );

        router[method](
            path,
            ...middleware,
        );
    }

    const routes = [
        {
            method: 'post',
            path: '/login',
            access: ACCESS.PUBLIC,
            operation: 'login',
            controller: controllers.auth.loginController,
            limiter: authenticationRateLimiter,
            body: loginSchema,
        },
        {
            method: 'post',
            path: '/logout',
            access: ACCESS.SESSION,
            operation: 'logout',
            controller: controllers.auth.logoutController,
        },
        {
            method: 'get',
            path: '/me',
            access: ACCESS.SESSION,
            operation: 'identity',
            controller: controllers.auth.getIdentityController,
        },
        {
            method: 'get',
            path: '/sessions',
            access: ACCESS.FULL,
            operation: 'list_sessions',
            controller: controllers.auth.listSessionsController,
        },
        {
            method: 'delete',
            path: '/sessions/:sessionId',
            access: ACCESS.FULL,
            operation: 'revoke_session',
            controller: controllers.auth.revokeSessionController,
            limiter: sensitiveOperationRateLimiter,
            params: sessionIdSchema,
        },
        {
            method: 'post',
            path: '/sessions/revoke-all',
            access: ACCESS.FULL,
            operation: 'revoke_all_sessions',
            controller: controllers.auth.revokeAllSessionsController,
            limiter: sensitiveOperationRateLimiter,
            body: revokeAllSessionsSchema,
        },
        {
            method: 'post',
            path: '/mfa/enroll',
            access: ACCESS.SESSION,
            operation: 'begin_mfa_enrollment',
            controller: controllers.mfa.beginMfaEnrollmentController,
            limiter: challengeLimiter,
            body: beginEnrollmentSchema,
        },
        {
            method: 'post',
            path: '/mfa/enroll/confirm',
            access: ACCESS.SESSION,
            operation: 'confirm_mfa_enrollment',
            controller: controllers.mfa.confirmMfaEnrollmentController,
            limiter: challengeLimiter,
            body: confirmEnrollmentSchema,
        },
        {
            method: 'post',
            path: '/mfa/challenge',
            access: ACCESS.SESSION,
            operation: 'complete_mfa_challenge',
            controller: controllers.mfa.completeMfaChallengeController,
            limiter: challengeLimiter,
            body: mfaChallengeSchema,
        },
        {
            method: 'post',
            path: '/mfa/replace',
            access: ACCESS.FULL,
            operation: 'begin_mfa_replacement',
            controller: controllers.mfa.beginMfaReplacementController,
            limiter: sensitiveOperationRateLimiter,
            body: beginMfaReplacementSchema,
        },
        {
            method: 'post',
            path: '/mfa/replace/confirm',
            access: ACCESS.FULL,
            operation: 'confirm_mfa_replacement',
            controller: controllers.mfa.confirmMfaReplacementController,
            limiter: sensitiveOperationRateLimiter,
            body: confirmMfaReplacementSchema,
        },
        {
            method: 'post',
            path: '/mfa/disable',
            access: ACCESS.FULL,
            operation: 'disable_mfa',
            controller: controllers.mfa.disableMfaController,
            limiter: sensitiveOperationRateLimiter,
            body: disableMfaSchema,
        },
        {
            method: 'post',
            path: '/mfa/recovery-codes/regenerate',
            access: ACCESS.FULL,
            operation: 'regenerate_recovery_codes',
            controller: controllers.mfa.regenerateRecoveryCodesController,
            limiter: sensitiveOperationRateLimiter,
            body: regenerateRecoveryCodesSchema,
        },
        {
            method: 'post',
            path: '/email/verification/request',
            access: ACCESS.SESSION,
            operation: 'request_email_verification',
            controller: controllers.verification.requestEmailVerificationController,
            limiter: recoveryLimiter,
            body: requestEmailVerificationSchema,
        },
        {
            method: 'post',
            path: '/email/verification/resend',
            access: ACCESS.SESSION,
            operation: 'resend_email_verification',
            controller: controllers.verification.resendEmailVerificationController,
            limiter: recoveryLimiter,
            body: resendEmailVerificationSchema,
        },
        {
            method: 'post',
            path: '/email/verification/confirm',
            access: ACCESS.SESSION,
            operation: 'confirm_email_verification',
            controller: controllers.verification.confirmEmailVerificationController,
            limiter: challengeLimiter,
            body: confirmEmailVerificationSchema,
        },
        {
            method: 'post',
            path: '/password/reset/request',
            access: ACCESS.PUBLIC,
            operation: 'request_password_reset',
            controller: controllers.password.requestPasswordResetController,
            limiter: recoveryLimiter,
            body: requestPasswordResetSchema,
        },
        {
            method: 'post',
            path: '/password/reset/resend',
            access: ACCESS.PUBLIC,
            operation: 'resend_password_reset',
            controller: controllers.password.resendPasswordResetController,
            limiter: recoveryLimiter,
            body: requestPasswordResetSchema,
        },
        {
            method: 'post',
            path: '/password/reset/confirm',
            access: ACCESS.PUBLIC,
            operation: 'confirm_password_reset',
            controller: controllers.password.confirmPasswordResetController,
            limiter: challengeLimiter,
            body: confirmPasswordResetSchema,
        },
        {
            method: 'post',
            path: '/password/change',
            access: ACCESS.SESSION,
            operation: 'change_password',
            controller: controllers.password.changePasswordController,
            limiter: sensitiveOperationRateLimiter,
            body: passwordChangeSchema,
        },
        {
            method: 'post',
            path: '/csrf',
            access: ACCESS.SESSION,
            operation: 'recover_csrf',
            controller: controllers.csrf.recoverCsrfTokenController,
            limiter: csrfRecoveryLimiter,
            csrf: false,
        },
    ];

    const registered = new Set();

    for (const route of routes) {
        const key =
            `${route.method.toUpperCase()} ${route.path}`;

        if (registered.has(key)) {
            throw new TypeError(
                `Duplicate authentication route: ${key}`,
            );
        }

        registered.add(key);

        register(route);
    }

    return router;
}