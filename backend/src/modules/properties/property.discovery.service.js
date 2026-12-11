import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/index.js';

import {
    NotFoundError,
} from '../../errors/not-found.error.js';

import {
    validatePublicPropertyFilters,
    validatePropertySlug,
} from './property.validation.js';

import {
    validateDiscoveryLimit,
} from './property.search.policy.js';

import {
    listPublicProperties,
    findPublicPropertyBySlug,
} from './property.repository.js';

import {
    searchPublicProperties,
} from './property.public.service.js';

import {
    validateEngagementPublicId,
    validateEngagementPagination,
} from './property.engagement.validation.js';

const readOptions = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.REPEATABLE_READ,
});

export function getFeaturedProperties(limit) {
    return searchPublicProperties({
        page: 1,
        limit: validateDiscoveryLimit(limit),
        featuredOnly: true,
        sort: 'newest',
    });
}

export function getRecentlyPublishedProperties(limit) {
    return searchPublicProperties({
        page: 1,
        limit: validateDiscoveryLimit(limit),
        sort: 'newest',
    });
}

export function getAvailableProperties(limit) {
    return searchPublicProperties({
        page: 1,
        limit: validateDiscoveryLimit(limit),
        availableNow: true,
        sort: 'newest',
    });
}

export function getRelatedProperties(slug, requestedLimit) {
    const propertySlug = validatePropertySlug(slug);
    const limit = validateDiscoveryLimit(requestedLimit);

    return withTransaction(async (connection) => {
        const property = await findPublicPropertyBySlug(
            propertySlug,
            connection,
        );

        if (!property) {
            throw new NotFoundError();
        }

        const common = {
            page: 1,
            limit,
            propertyTypeId:
                property.property_type_public_id,
            listingType: property.listing_type,
            excludePropertyId: property.public_id,
            sort: 'newest',
        };

        const nearby = await listPublicProperties(
            validatePublicPropertyFilters({
                ...common,
                locationId: property.location_public_id,
            }),
            connection,
        );

        const items = [...nearby.items];

        if (items.length < limit) {
            const broader = await listPublicProperties(
                validatePublicPropertyFilters(common),
                connection,
            );

            const seen = new Set(
                items.map((item) => item.public_id),
            );

            for (const candidate of broader.items) {
                if (seen.has(candidate.public_id)) {
                    continue;
                }

                items.push(candidate);
                seen.add(candidate.public_id);

                if (items.length >= limit) {
                    break;
                }
            }
        }

        return {
            propertyId: property.public_id,
            items,
            count: items.length,
        };
    }, readOptions);
}

/*
 * Reuses the existing authenticated engagement service.
 * No customer identity is accepted from request input.
 */
export function createSavedSearchExecutionService({
    engagementService,
} = {}) {
    if (
        !engagementService ||
        typeof engagementService.getSavedSearch !== 'function'
    ) {
        throw new TypeError(
            'Authorized property engagement service required.',
        );
    }

    return Object.freeze({
        async executeSavedSearch(
            context,
            searchId,
            paginationInput = {},
        ) {
            const publicId =
                validateEngagementPublicId(searchId);

            const pagination =
                validateEngagementPagination(
                    paginationInput,
                );

            const savedSearch =
                await engagementService.getSavedSearch(
                    context,
                    publicId,
                );

            const result = await searchPublicProperties({
                ...savedSearch.filters,
                page: pagination.page,
                limit: pagination.limit,
            });

            return {
                savedSearch: {
                    publicId: savedSearch.publicId,
                    name: savedSearch.name,
                    notificationsEnabled:
                        savedSearch.notificationsEnabled,
                },
                items: result.items,
                pagination: result.pagination,
            };
        },
    });
}
