import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/index.js';

import {
    BadRequestError,
} from '../../errors/validation.error.js';

import {
    NotFoundError,
} from '../../errors/not-found.error.js';

import {
    PROPERTY_ENGAGEMENT_LIMITS,
    validateEngagementPublicId,
    validateEngagementPagination,
    validateSavedPropertySearch,
    validateSavedSearchPreferences,
    decodeSavedSearchFilters,
} from './property.engagement.validation.js';

import {
    lockEngagementClient,
    lockPublicFavouriteProperty,
    findFavourite,
    countClientFavourites,
    insertFavourite,
    removeFavourite,
    listClientFavourites,
    getClientFavouriteStatus,
    countPropertyFavourites,
} from './property.favourites.repository.js';

import {
    countActiveSavedSearches,
    findSavedSearch,
    lockSavedSearch,
    listSavedSearches,
    insertSavedSearch,
    replaceSavedSearch,
    updateSavedSearchPreferences,
    deactivateSavedSearch,
    getSavedSearchAggregateMetrics,
} from './property.saved-search.repository.js';

const writeOptions = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

const readOptions = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.REPEATABLE_READ,
});

function normalizeClientId(value) {
    const valid =
        (
            typeof value === 'string' &&
            /^[1-9][0-9]{0,19}$/.test(value)
        ) ||
        (
            Number.isSafeInteger(value) &&
            value > 0
        );

    if (
        !valid ||
        BigInt(value) > 18446744073709551615n
    ) {
        throw new TypeError(
            'Invalid authorized client identity.',
        );
    }

    return String(value);
}

function requireSearch(search) {
    if (!search) {
        throw new NotFoundError();
    }

    return search;
}

function serializeSavedSearch(row) {
    requireSearch(row);

    return {
        publicId: row.public_id,
        name: row.name,
        filters: decodeSavedSearchFilters(
            row.filters_json,
        ),
        notificationsEnabled:
            Number(row.notifications_enabled) === 1,
        lastNotifiedAt: row.last_notified_at,
        isActive: Number(row.is_active) === 1,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    };
}

export function createPropertyEngagementClientService({
    authorizeClient,
} = {}) {
    if (typeof authorizeClient !== 'function') {
        throw new TypeError(
            'Trusted client authorization adapter required.',
        );
    }

    async function resolveClient(context) {
        const actor = await authorizeClient(context);

        return normalizeClientId(actor?.clientId);
    }

    async function lockClient(clientId, connection) {
        const client = await lockEngagementClient(
            clientId,
            connection,
        );

        if (!client) {
            throw new NotFoundError();
        }
    }

    return Object.freeze({
        async listFavourites(context, input = {}) {
            const clientId = await resolveClient(context);
            const pagination =
                validateEngagementPagination(input);

            return withTransaction(
                (connection) => listClientFavourites(
                    clientId,
                    pagination,
                    connection,
                ),
                readOptions,
            );
        },

        async getFavouriteStatus(context, propertyId) {
            const clientId = await resolveClient(context);
            const publicId =
                validateEngagementPublicId(propertyId);

            return getClientFavouriteStatus(
                clientId,
                publicId,
            );
        },

        async addFavourite(context, propertyId) {
            const clientId = await resolveClient(context);
            const publicId =
                validateEngagementPublicId(propertyId);

            return withTransaction(async (connection) => {
                await lockClient(clientId, connection);

                const property =
                    await lockPublicFavouriteProperty(
                        publicId,
                        connection,
                    );

                if (!property) {
                    throw new NotFoundError();
                }

                const existing = await findFavourite(
                    clientId,
                    property.id,
                    connection,
                );

                if (existing) {
                    return {
                        propertyId: publicId,
                        isFavourite: true,
                        created: false,
                        favouritedAt: existing.created_at,
                    };
                }

                const count = await countClientFavourites(
                    clientId,
                    connection,
                );

                if (
                    count >=
                    PROPERTY_ENGAGEMENT_LIMITS.maximumFavourites
                ) {
                    throw new BadRequestError(
                        'Favourite property limit reached.',
                    );
                }

                await insertFavourite(
                    clientId,
                    property.id,
                    connection,
                );

                const created = await findFavourite(
                    clientId,
                    property.id,
                    connection,
                );

                if (!created) {
                    throw new Error(
                        'Favourite persistence verification failed.',
                    );
                }

                return {
                    propertyId: publicId,
                    isFavourite: true,
                    created: true,
                    favouritedAt: created.created_at,
                };
            }, writeOptions);
        },

        async removeFavourite(context, propertyId) {
            const clientId = await resolveClient(context);
            const publicId =
                validateEngagementPublicId(propertyId);

            return withTransaction(async (connection) => {
                await lockClient(clientId, connection);

                const removed = await removeFavourite(
                    clientId,
                    publicId,
                    connection,
                );

                return {
                    propertyId: publicId,
                    isFavourite: false,
                    removed,
                };
            }, writeOptions);
        },

        async listSavedSearches(context, input = {}) {
            const clientId = await resolveClient(context);
            const pagination =
                validateEngagementPagination(input);

            return withTransaction(async (connection) => {
                const result = await listSavedSearches(
                    clientId,
                    pagination,
                    connection,
                );

                return {
                    items: result.items.map(
                        serializeSavedSearch,
                    ),
                    pagination: result.pagination,
                };
            }, readOptions);
        },

        async getSavedSearch(context, searchId) {
            const clientId = await resolveClient(context);
            const publicId =
                validateEngagementPublicId(searchId);

            return serializeSavedSearch(
                await findSavedSearch(clientId, publicId),
            );
        },

        async createSavedSearch(context, input) {
            const clientId = await resolveClient(context);
            const data = validateSavedPropertySearch(input);

            return withTransaction(async (connection) => {
                await lockClient(clientId, connection);

                const count = await countActiveSavedSearches(
                    clientId,
                    connection,
                );

                if (
                    count >=
                    PROPERTY_ENGAGEMENT_LIMITS.maximumSavedSearches
                ) {
                    throw new BadRequestError(
                        'Saved property search limit reached.',
                    );
                }

                const publicId = await insertSavedSearch(
                    clientId,
                    data,
                    connection,
                );

                return serializeSavedSearch(
                    await findSavedSearch(
                        clientId,
                        publicId,
                        connection,
                    ),
                );
            }, writeOptions);
        },

        async replaceSavedSearch(
            context,
            searchId,
            input,
        ) {
            const clientId = await resolveClient(context);
            const publicId =
                validateEngagementPublicId(searchId);

            const data = validateSavedPropertySearch(input);

            return withTransaction(async (connection) => {
                await lockClient(clientId, connection);

                requireSearch(await lockSavedSearch(
                    clientId,
                    publicId,
                    connection,
                ));

                await replaceSavedSearch(
                    clientId,
                    publicId,
                    data,
                    connection,
                );

                return serializeSavedSearch(
                    await findSavedSearch(
                        clientId,
                        publicId,
                        connection,
                    ),
                );
            }, writeOptions);
        },

        async updateSavedSearchPreferences(
            context,
            searchId,
            input,
        ) {
            const clientId = await resolveClient(context);
            const publicId =
                validateEngagementPublicId(searchId);

            const data =
                validateSavedSearchPreferences(input);

            return withTransaction(async (connection) => {
                await lockClient(clientId, connection);

                const existing = requireSearch(
                    await lockSavedSearch(
                        clientId,
                        publicId,
                        connection,
                    ),
                );

                if (
                    (Number(existing.notifications_enabled) === 1)
                    !== data.notificationsEnabled
                ) {
                    await updateSavedSearchPreferences(
                        clientId,
                        publicId,
                        data.notificationsEnabled,
                        connection,
                    );
                }

                return serializeSavedSearch(
                    await findSavedSearch(
                        clientId,
                        publicId,
                        connection,
                    ),
                );
            }, writeOptions);
        },

        async deleteSavedSearch(context, searchId) {
            const clientId = await resolveClient(context);
            const publicId =
                validateEngagementPublicId(searchId);

            return withTransaction(async (connection) => {
                await lockClient(clientId, connection);

                requireSearch(await lockSavedSearch(
                    clientId,
                    publicId,
                    connection,
                ));

                await deactivateSavedSearch(
                    clientId,
                    publicId,
                    connection,
                );

                return {
                    publicId,
                    deleted: true,
                    notificationsEnabled: false,
                };
            }, writeOptions);
        },
    });
}

export function createPropertyEngagementAdminService({
    authorizeAdministrator,
    reportingPermission,
} = {}) {
    if (
        typeof authorizeAdministrator !== 'function' ||
        typeof reportingPermission !== 'string' ||
        !reportingPermission.trim()
    ) {
        throw new TypeError(
            'Trusted reporting authorization required.',
        );
    }

    async function authorize(context) {
        const actor = await authorizeAdministrator(
            context,
            reportingPermission,
            { requiredScope: 'all' },
        );

        if (!actor?.administratorId) {
            throw new TypeError(
                'Authorized administrator identity required.',
            );
        }
    }

    return Object.freeze({
        async getPropertyFavouriteMetrics(
            context,
            propertyId,
        ) {
            await authorize(context);

            const publicId =
                validateEngagementPublicId(propertyId);

            return {
                propertyId: publicId,
                favourites: await countPropertyFavourites(
                    publicId,
                ),
            };
        },

        async getSavedSearchMetrics(context) {
            await authorize(context);

            return getSavedSearchAggregateMetrics();
        },
    });
}
