import {
    verifiedSession,
} from '../dashboard/dashboard.contract.mjs';

const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validPublicId(value) {
    return typeof value === 'string' &&
        uuidPattern.test(value) &&
        value !== '00000000-0000-0000-0000-000000000000';
}

export function normalizeProfileUpdate(input) {
    if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input)
    ) {
        throw new TypeError('Invalid profile update.');
    }

    const limits = {
        firstName: 100,
        lastName: 100,
        phone: 32,
        companyName: 200,
    };

    const output = {};

    for (const [key, value] of Object.entries(input)) {
        if (!Object.hasOwn(limits, key)) {
            throw new TypeError('Unsupported profile field.');
        }

        const optional =
            key === 'phone' ||
            key === 'companyName';

        if (optional && value === null) {
            output[key] = null;
            continue;
        }

        if (
            typeof value !== 'string' ||
            !value.trim() ||
            value.trim().length > limits[key]
        ) {
            throw new TypeError('Invalid profile field.');
        }

        output[key] = value.trim();
    }

    if (!Object.keys(output).length) {
        throw new TypeError('No profile changes supplied.');
    }

    return output;
}

export function normalizeNotificationPage(envelope) {
    const items = envelope?.data;
    const pagination = envelope?.metadata?.pagination;

    if (
        envelope?.success !== true ||
        !Array.isArray(items) ||
        items.length > 20 ||
        !pagination ||
        typeof pagination.hasMore !== 'boolean'
    ) {
        throw new TypeError('Invalid notification response.');
    }

    const records = items.map(item => {
        if (
            !validPublicId(item?.publicId) ||
            typeof item.title !== 'string' ||
            typeof item.body !== 'string'
        ) {
            throw new TypeError('Invalid notification record.');
        }

        return {
            publicId: item.publicId,
            title: item.title,
            body: item.body,
            readAt: typeof item.readAt === 'string'
                ? item.readAt
                : null,
            createdAt: typeof item.createdAt === 'string'
                ? item.createdAt
                : null,
        };
    });

    const cursor = pagination.nextCursor ?? null;

    if (
        pagination.hasMore &&
        (
            !validPublicId(cursor) ||
            !records.length ||
            records[records.length - 1].publicId !== cursor
        )
    ) {
        throw new TypeError('Invalid notification cursor.');
    }

    return {
        records,
        nextCursor: pagination.hasMore ? cursor : null,
    };
}

export function createSpecializedOperations({
    actor,
    enabled,
    getSession,
    request,
}) {
    if (
        !['client', 'admin'].includes(actor) ||
        typeof enabled !== 'function' ||
        typeof getSession !== 'function' ||
        typeof request !== 'function'
    ) {
        throw new TypeError('Invalid operation dependencies.');
    }

    function sessionIdentity() {
        const session = getSession();

        if (
            enabled() !== true ||
            !verifiedSession(session, actor)
        ) {
            throw new Error('Authenticated operation unavailable.');
        }

        return JSON.stringify([
            session.actor.actorPublicId,
            session.sessionPublicId,
        ]);
    }

    async function execute(options) {
        const identity = sessionIdentity();

        if (options.signal?.aborted) {
            throw new Error('Request interrupted.');
        }

        const response = await request(options);

        if (
            options.signal?.aborted ||
            identity !== sessionIdentity()
        ) {
            throw new Error('Session changed.');
        }

        if (response?.success !== true) {
            throw new Error('Operation not confirmed.');
        }

        return response;
    }


    function requirePropertyActor(expectedActor) {
        if (actor !== expectedActor) {
            throw new Error('Property operation unavailable.');
        }
    }

    function requirePropertyId(value) {
        if (!validPublicId(value)) {
            throw new TypeError('Invalid property identifier.');
        }
    }

    function propertyPagination(page) {
        if (
            !Number.isSafeInteger(page) ||
            page < 1 ||
            page > 10000
        ) {
            throw new TypeError('Invalid property page.');
        }

        return {
            page,
            limit: 20,
        };
    }

    function propertyPath(namespace, collection, publicId) {
        requirePropertyId(publicId);

        return `/${namespace}/properties/${collection}/${publicId}`;
    }

    function adminPropertyPath(publicId) {
        requirePropertyId(publicId);

        return `/admin/properties/${publicId}`;
    }

    return Object.freeze({

        async listPropertyFavourites(signal) {
            requirePropertyActor('client');

            return execute({
                path: '/client/properties/favourites',
                method: 'GET',
                params: { page: 1, limit: 20 },
                signal,
            });
        },

        async getPropertyFavourite(publicId, signal) {
            requirePropertyActor('client');

            return execute({
                path: propertyPath(
                    'client',
                    'favourites',
                    publicId,
                ),
                method: 'GET',
                signal,
            });
        },

        async addPropertyFavourite(publicId, signal) {
            requirePropertyActor('client');

            return execute({
                path: propertyPath(
                    'client',
                    'favourites',
                    publicId,
                ),
                method: 'PUT',
                signal,
            });
        },

        async removePropertyFavourite(publicId, signal) {
            requirePropertyActor('client');

            return execute({
                path: propertyPath(
                    'client',
                    'favourites',
                    publicId,
                ),
                method: 'DELETE',
                signal,
            });
        },

        async listPropertySavedSearches(signal) {
            requirePropertyActor('client');

            return execute({
                path: '/client/properties/saved-searches',
                method: 'GET',
                params: { page: 1, limit: 20 },
                signal,
            });
        },

        async getPropertySavedSearch(publicId, signal) {
            requirePropertyActor('client');

            return execute({
                path: propertyPath(
                    'client',
                    'saved-searches',
                    publicId,
                ),
                method: 'GET',
                signal,
            });
        },

        async getPropertySavedSearchResults(
            publicId,
            page = 1,
            signal,
        ) {
            requirePropertyActor('client');

            return execute({
                path: propertyPath(
                    'client',
                    'saved-searches',
                    publicId,
                ) + '/results',
                method: 'GET',
                params: propertyPagination(page),
                signal,
            });
        },

        async deletePropertySavedSearch(publicId, signal) {
            requirePropertyActor('client');

            return execute({
                path: propertyPath(
                    'client',
                    'saved-searches',
                    publicId,
                ),
                method: 'DELETE',
                signal,
            });
        },

        async listAdminProperties(page = 1, signal) {
            requirePropertyActor('admin');

            return execute({
                path: '/admin/properties',
                method: 'GET',
                params: propertyPagination(page),
                signal,
            });
        },

        async getAdminProperty(publicId, signal) {
            requirePropertyActor('admin');

            return execute({
                path: adminPropertyPath(publicId),
                method: 'GET',
                signal,
            });
        },

        async getAdminPropertyAmenities(publicId, signal) {
            requirePropertyActor('admin');

            return execute({
                path: adminPropertyPath(publicId) + '/amenities',
                method: 'GET',
                signal,
            });
        },

        async getAdminPropertyFeatures(publicId, signal) {
            requirePropertyActor('admin');

            return execute({
                path: adminPropertyPath(publicId) + '/features',
                method: 'GET',
                signal,
            });
        },

        async getAdminPropertyMedia(publicId, signal) {
            requirePropertyActor('admin');

            return execute({
                path: adminPropertyPath(publicId) + '/media',
                method: 'GET',
                signal,
            });
        },

        async getAdminPropertyPriceHistory(publicId, signal) {
            requirePropertyActor('admin');

            return execute({
                path: adminPropertyPath(publicId) + '/price-history',
                method: 'GET',
                signal,
            });
        },

        async listAdminPropertyUnits(
            publicId,
            page = 1,
            signal,
        ) {
            requirePropertyActor('admin');

            return execute({
                path: adminPropertyPath(publicId) + '/units',
                method: 'GET',
                params: propertyPagination(page),
                signal,
            });
        },

        async getAdminPropertyUnit(
            publicId,
            unitPublicId,
            signal,
        ) {
            requirePropertyActor('admin');
            requirePropertyId(unitPublicId);

            return execute({
                path: adminPropertyPath(publicId) +
                    '/units/' + unitPublicId,
                method: 'GET',
                signal,
            });
        },

        async getAdminPropertyUnitPriceHistory(
            publicId,
            unitPublicId,
            signal,
        ) {
            requirePropertyActor('admin');
            requirePropertyId(unitPublicId);

            return execute({
                path: adminPropertyPath(publicId) +
                    '/units/' + unitPublicId +
                    '/price-history',
                method: 'GET',
                signal,
            });
        },

        async listAdminPropertyFeatureDefinitions(signal) {
            requirePropertyActor('admin');

            return execute({
                path: '/admin/properties/feature-definitions',
                method: 'GET',
                signal,
            });
        },

        async getAdminPropertyFavouriteMetrics(
            publicId,
            signal,
        ) {
            requirePropertyActor('admin');

            return execute({
                path: adminPropertyPath(publicId) +
                    '/reporting/favourites',
                method: 'GET',
                signal,
            });
        },

        async getAdminSavedSearchMetrics(signal) {
            requirePropertyActor('admin');

            return execute({
                path: '/admin/properties/reporting/saved-searches',
                method: 'GET',
                signal,
            });
        },

        async listNotifications({
            cursor = null,
            signal,
        } = {}) {
            if (cursor !== null && !validPublicId(cursor)) {
                throw new TypeError('Invalid cursor.');
            }

            const response = await execute({
                path: `/${actor}/notifications`,
                method: 'GET',
                params: {
                    limit: 20,
                    ...(cursor
                        ? { beforePublicId: cursor }
                        : {}),
                },
                signal,
            });

            return normalizeNotificationPage(response);
        },

        async markNotificationRead(publicId) {
            if (!validPublicId(publicId)) {
                throw new TypeError('Invalid notification identifier.');
            }

            await execute({
                path: `/${actor}/notifications/${publicId}/read`,
                method: 'PATCH',
                data: {},
            });
        },

        async markAllNotificationsRead() {
            await execute({
                path: `/${actor}/notifications/read-all`,
                method: 'PATCH',
                data: {},
            });
        },

        async getProfile(signal) {
            if (actor !== 'client') {
                throw new Error('Customer profile unavailable.');
            }

            const response = await execute({
                path: '/client/clients',
                method: 'GET',
                signal,
            });

            if (
                !response.data ||
                typeof response.data !== 'object' ||
                Array.isArray(response.data)
            ) {
                throw new TypeError('Invalid profile response.');
            }

            const result = {};

            for (const field of [
                'firstName',
                'lastName',
                'email',
                'phone',
                'companyName',
                'status',
            ]) {
                const value = response.data[field];

                if (typeof value === 'string' || value === null) {
                    result[field] = value;
                }
            }

            return result;
        },

        async updateProfile(input) {
            if (actor !== 'client') {
                throw new Error('Customer profile unavailable.');
            }

            await execute({
                path: '/client/clients',
                method: 'PATCH',
                data: normalizeProfileUpdate(input),
            });
        },
    });
}