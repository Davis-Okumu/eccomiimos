import { Router } from 'express';

import {
    AuthenticationError,
} from '../../errors/authentication.error.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    validateRequest,
} from '../../middleware/validate-request.middleware.js';

import {
    listNotificationsValidation,
    notificationIdentifierValidation,
    notificationMutationValidation,
    emptyNotificationQueryValidation,
    emptyNotificationMutationValidation,
    updateInAppNotificationPreferenceValidation,
} from './notification.validation.js';

import {
    listNotificationsController,
    getNotificationController,
    getUnreadCountController,
    readNotificationController,
    readAllNotificationsController,
    dismissNotificationController,
    listNotificationPreferencesController,
    updateInAppNotificationPreferenceController,
} from './notification.controller.js';

function requireNotificationActor(actorType) {
    return function notificationActorMiddleware(req, res, next) {
        if (!req.auth?.actorId) {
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

export function createNotificationRouter({ actorType }) {
    if (!['admin', 'client'].includes(actorType)) {
        throw new TypeError('Invalid notification interface.');
    }

    const router = Router();

    // Mount only inside the protected interface router,
    // after session authentication and CSRF enforcement.
    router.use(requireNotificationActor(actorType));

    router.get(
        '/',
        validateRequest(listNotificationsValidation),
        listNotificationsController,
    );

    router.get(
        '/unread-count',
        validateRequest(emptyNotificationQueryValidation),
        getUnreadCountController,
    );

    router.get(
        '/preferences',
        validateRequest(emptyNotificationQueryValidation),
        listNotificationPreferencesController,
    );

    router.patch(
        '/preferences',
        validateRequest(updateInAppNotificationPreferenceValidation),
        updateInAppNotificationPreferenceController,
    );

    router.patch(
        '/read-all',
        validateRequest(emptyNotificationMutationValidation),
        readAllNotificationsController,
    );

    router.get(
        '/:publicId',
        validateRequest(notificationIdentifierValidation),
        getNotificationController,
    );

    router.patch(
        '/:publicId/read',
        validateRequest(notificationMutationValidation),
        readNotificationController,
    );

    router.delete(
        '/:publicId',
        validateRequest(notificationMutationValidation),
        dismissNotificationController,
    );

    return router;
}

export function createAdminNotificationRouter() {
    return createNotificationRouter({
        actorType: 'admin',
    });
}

export function createClientNotificationRouter() {
    return createNotificationRouter({
        actorType: 'client',
    });
}

export const NOTIFICATION_HTTP_CAPABILITIES = Object.freeze({
    adminInterfacePrepared: true,
    clientInterfacePrepared: true,
    sharedBusinessLogic: true,
    ownerScopedOperations: true,
    notificationListing: true,
    notificationInspection: true,
    unreadCount: true,
    markRead: true,
    markAllRead: true,
    dismissal: true,
    preferenceListing: true,
    preferenceMutation: true,
    preferenceMutationScope: 'in_app',
    consentMutation: false,
    centralRegistration: true,
    runtimeVerified: false,
});
