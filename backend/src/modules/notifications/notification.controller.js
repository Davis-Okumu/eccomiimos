import {
    listOwnNotifications,
    getOwnNotification,
    getOwnUnreadNotificationCount,
    readOwnNotification,
    readAllOwnNotifications,
    dismissOwnNotification,
} from './notification.service.js';

import {
    listOwnNotificationPreferences,
    updateOwnNotificationPreference,
} from './preferences.service.js';

import {
    sendSuccess,
    sendPaginated,
} from '../../utils/response.utils.js';

export async function listNotificationsController(req, res) {
    const result = await listOwnNotifications({
        ...req.validated.query,
        auth: req.auth,
    });

    return sendPaginated(
        res,
        result.items,
        result.pagination,
    );
}

export async function getNotificationController(req, res) {
    const result = await getOwnNotification({
        auth: req.auth,
        publicId: req.validated.params.publicId,
    });

    return sendSuccess(res, result);
}

export async function getUnreadCountController(req, res) {
    const result = await getOwnUnreadNotificationCount({
        auth: req.auth,
    });

    return sendSuccess(res, result);
}

export async function readNotificationController(req, res) {
    const result = await readOwnNotification({
        auth: req.auth,
        publicId: req.validated.params.publicId,
    });

    return sendSuccess(res, result);
}

export async function readAllNotificationsController(req, res) {
    const result = await readAllOwnNotifications({
        auth: req.auth,
    });

    return sendSuccess(res, result);
}

export async function dismissNotificationController(req, res) {
    const result = await dismissOwnNotification({
        auth: req.auth,
        publicId: req.validated.params.publicId,
    });

    return sendSuccess(res, result);
}

export async function listNotificationPreferencesController(
    req,
    res,
) {
    const result = await listOwnNotificationPreferences({
        auth: req.auth,
    });

    return sendSuccess(res, result);
}

export async function updateInAppNotificationPreferenceController(
    req,
    res,
) {
    const result = await updateOwnNotificationPreference({
        auth: req.auth,
        notificationType: req.validated.body.notificationType,
        enabled: req.validated.body.enabled,

        // Never permit this endpoint to alter email/SMS
        // preferences or communications consent.
        channel: 'in_app',
    });

    return sendSuccess(res, result);
}