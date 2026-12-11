import { Router } from 'express';

import {
    asyncHandler,
} from '../../middleware/async-handler.js';

import {
    requireJson,
} from '../../middleware/content-type.middleware.js';

import {
    validateRequest,
} from '../../middleware/validate-request.middleware.js';

import {
    sensitiveOperationRateLimiter,
} from '../../middleware/rate-limit.middleware.js';

import {
    AuthenticationError,
} from '../../errors/authentication.error.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    createAccountConsentControllers,
} from './consent.controller.js';

import {
    accountConsentInspectionValidation,
    accountConsentMutationValidation,
    accountConsentWithdrawalValidation,
    accountPreferenceListValidation,
    accountInAppPreferenceValidation,
} from './consent.validation.js';

// HTTP activation remains deliberately disabled.
// Central integration must reconcile authentication,
// CSRF, permissions, response privacy and service contracts.
const ACCOUNT_CONSENT_HTTP_ENABLED = false;

function requireActor(actorType) {
    return function accountConsentActor(req, res, next) {
        if (!req.auth?.actorId || !req.auth?.sessionId) {
            return next(new AuthenticationError());
        }

        if (
            req.auth.actorType !== actorType ||
            req.auth.mustChangePassword !== false ||
            (
                req.auth.mfaRequired === true &&
                req.auth.mfaVerified !== true
            )
        ) {
            return next(new AuthorizationError());
        }

        return next();
    };
}

function preventCaching(req, res, next) {
    res.setHeader(
        'Cache-Control',
        'no-store, private, max-age=0',
    );

    res.setHeader('Referrer-Policy', 'no-referrer');

    return next();
}

function requireActivation(req, res, next) {
    if (ACCOUNT_CONSENT_HTTP_ENABLED !== true) {
        return res.status(503).json({
            success: false,
            error: {
                code: 'COMMUNICATION_PREFERENCES_UNAVAILABLE',
                message:
                    'Communication preferences are unavailable.',
            },
        });
    }

    return next();
}

/**
 * Mount only inside the corresponding authenticated
 * interface after session and CSRF middleware.
 */
export function createAccountConsentRouter({
    secret,
    actorType,
}) {
    if (!['admin', 'client'].includes(actorType)) {
        throw new TypeError(
            'Unsupported consent interface.',
        );
    }

    const router = Router();

    const controllers = createAccountConsentControllers({
        secret,
        actorType,
    });

    router.use(preventCaching);
    router.use(requireActor(actorType));
    router.use(requireActivation);

    router.get(
        '/consent',
        validateRequest(accountConsentInspectionValidation),
        asyncHandler(controllers.inspectConsent),
    );

    router.put(
        '/consent',
        sensitiveOperationRateLimiter,
        requireJson,
        validateRequest(accountConsentMutationValidation),
        asyncHandler(controllers.recordConsent),
    );

    router.post(
        '/consent/withdraw',
        sensitiveOperationRateLimiter,
        requireJson,
        validateRequest(accountConsentWithdrawalValidation),
        asyncHandler(controllers.withdrawConsent),
    );

    router.get(
        '/preferences',
        validateRequest(accountPreferenceListValidation),
        asyncHandler(controllers.listPreferences),
    );

    router.patch(
        '/preferences/in-app',
        sensitiveOperationRateLimiter,
        requireJson,
        validateRequest(accountInAppPreferenceValidation),
        asyncHandler(controllers.updateInAppPreference),
    );

    return router;
}

export function createAdminAccountConsentRouter({
    secret,
}) {
    return createAccountConsentRouter({
        secret,
        actorType: 'admin',
    });
}

export function createClientAccountConsentRouter({
    secret,
}) {
    return createAccountConsentRouter({
        secret,
        actorType: 'client',
    });
}

export const ACCOUNT_CONSENT_HTTP_CAPABILITIES =
    Object.freeze({
        administratorInterfacePrepared: true,
        clientInterfacePrepared: true,
        sharedServiceIntegration: true,
        ownAccountInspectionPrepared: true,
        ownAccountMutationPrepared: true,
        withdrawalPrepared: true,
        inAppPreferenceMutationPrepared: true,
        externalPreferenceBypassEnabled: false,
        crossAccountMutationEnabled: false,
        newsletterMutationEnabled: false,
        suppressedRecipientRenewalEnabled: false,
        centralRegistration: false,
        httpActivationReady: false,
        deliveryAuthorized: false,
        runtimeVerified: false,
    });
