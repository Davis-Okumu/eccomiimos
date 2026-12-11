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
    validatePropertyPublicId,
} from './property.validation.js';

import {
    listPublicProperties,
    findPublicPropertyBySlug,
} from './property.repository.js';

import {
    listActivePropertyTypes,
    listActivePropertyLocations,
    listActiveAmenities,
    listActivePropertyFeatures,
} from './property.catalogue.repository.js';

export function searchPublicProperties(input = {}) {
    const filters = validatePublicPropertyFilters(input);

    return withTransaction(
        (connection) => listPublicProperties(
            filters,
            connection,
        ),
        {
            isolationLevel:
                TRANSACTION_ISOLATION_LEVELS.REPEATABLE_READ,
        },
    );
}

export async function getPublicProperty(slug) {
    const property = await findPublicPropertyBySlug(
        validatePropertySlug(slug),
    );

    if (!property) {
        throw new NotFoundError();
    }

    return property;
}

export async function getPublicPropertyCatalogue() {
    const [types, locations, amenities] = await Promise.all([
        listActivePropertyTypes(),
        listActivePropertyLocations(),
        listActiveAmenities(),
    ]);

    return { types, locations, amenities };
}

export function getPublicPropertyFeatureDefinitions(typeId) {
    return listActivePropertyFeatures(
        validatePropertyPublicId(typeId),
    );
}
