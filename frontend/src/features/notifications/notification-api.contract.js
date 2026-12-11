const scope = 'client';
const base = `/${scope}/notifications`;

export const notificationTypes = Object.freeze([
    'account',
    'security',
    'property',
    'property_sale',
    'enquiry',
    'appointment',
    'construction',
    'project',
    'milestone',
    'task',
    'quotation',
    'contract',
    'invoice',
    'payment',
    'document',
    'system',
    'announcement',
]);

const typeSet = new Set(notificationTypes);

export function assertPublicId(value) {
    if (
        typeof value !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value) ||
        value === '00000000-0000-0000-0000-000000000000'
    ) {
        throw new TypeError('Invalid notification identifier.');
    }
    return value;
}

export function safeTargetPath(path) {
    if (
        typeof path !== 'string' ||
        path.length > 500 ||
        !/^\/[A-Za-z0-9/_-]*$/.test(path) ||
        path.includes('//')
    ) {
        return null;
    }

    if (scope === 'client') {
        if (!/^\/account(?:\/|$)/.test(path)) {
            return null;
        }
    } else {
        const permitted = [
            '/properties',
            '/projects',
            '/sales',
            '/customers',
            '/appointments',
            '/enquiries',
            '/quotations',
            '/invoices',
            '/payments',
            '/refunds',
            '/documents',
            '/security',
            '/notification-inbox',
        ];

        if (!permitted.some(
            prefix => path === prefix ||
                path.startsWith(`${prefix}/`),
        )) {
            return null;
        }
    }

    return path;
}

function envelope(value) {
    if (
        !value ||
        value.success !== true ||
        !Object.hasOwn(value, 'data')
    ) {
        throw new TypeError('Invalid notification response.');
    }

    return value;
}

function date(value, nullable = false) {
    if (nullable && value === null) {
        return null;
    }

    if (
        typeof value !== 'string' ||
        !Number.isFinite(Date.parse(value))
    ) {
        throw new TypeError('Invalid notification date.');
    }

    return value;
}

export function normalizeNotification(row) {
    if (
        !row ||
        !typeSet.has(row.notificationType) ||
        typeof row.title !== 'string' ||
        !row.title.trim() ||
        row.title.length > 510 ||
        typeof row.body !== 'string' ||
        row.body.length > 20000
    ) {
        throw new TypeError('Invalid notification record.');
    }

    return Object.freeze({
        publicId: assertPublicId(row.publicId),
        notificationType: row.notificationType,
        title: row.title,
        body: row.body,
        targetPath: safeTargetPath(row.targetPath),
        readAt: date(row.readAt, true),
        expiresAt: date(row.expiresAt, true),
        createdAt: date(row.createdAt),
    });
}

function normalizePreference(value) {
    if (
        !value ||
        !typeSet.has(value.notificationType) ||
        !['in_app', 'email', 'sms'].includes(value.channel) ||
        typeof value.enabled !== 'boolean' ||
        typeof value.mandatory !== 'boolean'
    ) {
        throw new TypeError('Invalid notification preference.');
    }

    const mandatory =
        value.channel === 'in_app' &&
        value.notificationType === 'security';

    if (
        mandatory !== value.mandatory ||
        (mandatory && !value.enabled)
    ) {
        throw new TypeError('Invalid mandatory preference.');
    }

    return Object.freeze({
        notificationType: value.notificationType,
        channel: value.channel,
        enabled: value.enabled,
        mandatory,
        explicitlyConfigured:
            value.explicitlyConfigured === true,
    });
}

export function createNotificationApi({
    request,
    isAuthorized,
}) {
    if (
        typeof request !== 'function' ||
        typeof isAuthorized !== 'function'
    ) {
        throw new TypeError('Trusted notification transport required.');
    }

    async function send(path, options = {}) {
        if (isAuthorized() !== true) {
            throw new Error('Notification access requires authentication.');
        }

        const result = await request({
            path: `${base}${path}`,
            method: 'GET',
            ...options,
        });

        return envelope(result);
    }

    return Object.freeze({
        async list({
            limit = 25,
            unreadOnly = false,
            notificationType = null,
            beforePublicId = null,
            signal,
        } = {}) {
            if (
                !Number.isInteger(limit) ||
                limit < 1 ||
                limit > 100 ||
                typeof unreadOnly !== 'boolean' ||
                (
                    notificationType !== null &&
                    !typeSet.has(notificationType)
                )
            ) {
                throw new TypeError('Invalid notification filter.');
            }

            const params = {
                limit: String(limit),
                unreadOnly: String(unreadOnly),
            };

            if (notificationType !== null) {
                params.notificationType = notificationType;
            }

            if (beforePublicId !== null) {
                params.beforePublicId = assertPublicId(beforePublicId);
            }

            const response = await send('', {
                params,
                signal,
            });

            const pagination = response.metadata?.pagination;

            if (
                !Array.isArray(response.data) ||
                response.data.length > limit ||
                !pagination ||
                pagination.limit !== limit ||
                typeof pagination.hasMore !== 'boolean'
            ) {
                throw new TypeError('Invalid notification page.');
            }

            const items = response.data.map(normalizeNotification);

            const nextCursor = pagination.hasMore
                ? assertPublicId(pagination.nextCursor)
                : null;

            if (
                pagination.hasMore &&
                (
                    !items.length ||
                    nextCursor !== items.at(-1).publicId ||
                    nextCursor === beforePublicId
                )
            ) {
                throw new TypeError('Invalid notification cursor.');
            }

            return {
                items,
                pagination: {
                    limit,
                    hasMore: pagination.hasMore,
                    nextCursor,
                },
            };
        },

        async get(publicId, signal) {
            const id = assertPublicId(publicId);

            const response = await send(`/${id}`, {
                signal,
            });

            const item = normalizeNotification(response.data);

            if (item.publicId !== id) {
                throw new Error('Notification response mismatch.');
            }

            return item;
        },

        async unreadCount(signal) {
            const response = await send('/unread-count', {
                signal,
            });

            const count = response.data?.unreadCount;

            if (
                typeof count !== 'string' ||
                !/^[0-9]{1,20}$/.test(count)
            ) {
                throw new TypeError('Invalid unread count.');
            }

            return count;
        },

        async markRead(publicId) {
            const id = assertPublicId(publicId);

            const response = await send(`/${id}/read`, {
                method: 'PATCH',
                data: {},
            });

            const item = normalizeNotification(response.data);

            if (item.publicId !== id || item.readAt === null) {
                throw new Error('Invalid notification update.');
            }

            return item;
        },

        async markAllRead() {
            const result = await send('/read-all', {
                method: 'PATCH',
                data: {},
            });

            return result.data;
        },

        async dismiss(publicId) {
            const id = assertPublicId(publicId);

            const result = await send(`/${id}`, {
                method: 'DELETE',
            });

            return result.data;
        },

        async preferences() {
            const response = await send('/preferences');

            if (!Array.isArray(response.data?.preferences)) {
                throw new TypeError('Invalid preference collection.');
            }

            return response.data.preferences.map(normalizePreference);
        },

        async updatePreference(notificationType, enabled) {
            if (
                !typeSet.has(notificationType) ||
                typeof enabled !== 'boolean' ||
                (notificationType === 'security' && !enabled)
            ) {
                throw new TypeError('Invalid preference update.');
            }

            const response = await send('/preferences', {
                method: 'PATCH',
                data: {
                    notificationType,
                    enabled,
                },
            });

            const result = normalizePreference(response.data);

            if (
                result.notificationType !== notificationType ||
                result.channel !== 'in_app' ||
                result.enabled !== enabled
            ) {
                throw new Error('Preference response mismatch.');
            }

            return result;
        },
    });
}