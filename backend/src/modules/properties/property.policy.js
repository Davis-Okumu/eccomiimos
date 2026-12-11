import {
    PROPERTY_STATUS,
    PROPERTY_STATUS_TRANSITIONS,
} from '../../constants/property.constants.js';

import {
    BadRequestError,
} from '../../errors/validation.error.js';

export const PROPERTY_LISTING_TYPE = Object.freeze({
    SALE: 'sale',
    RENT: 'rent',
});

export const PROPERTY_VISIBILITY = Object.freeze({
    PRIVATE: 'private',
    PUBLIC: 'public',
});

export const PROPERTY_POLICY = Object.freeze({
    defaultPageSize: 20,
    maximumPageSize: 100,
    maximumPage: 10000,
    maximumSearchLength: 150,
    maximumTitleLength: 255,
    maximumDescriptionLength: 100000,
});

export function assertPropertyTransition(current, next) {
    const transitions = PROPERTY_STATUS_TRANSITIONS[current];

    if (!Array.isArray(transitions) || !transitions.includes(next)) {
        throw new BadRequestError();
    }

    return next;
}

export function isPublicPropertyStatus(status) {
    return status === PROPERTY_STATUS.AVAILABLE;
}

export function assertPublishableProperty(property) {
    if (
        !property ||
        !property.title ||
        !property.slug ||
        !property.property_type_id ||
        !property.location_id ||
        !property.listing_type
    ) {
        throw new BadRequestError();
    }

    if (
        Number(property.price_on_request) !== 1 &&
        (
            property.asking_price === null ||
            property.asking_price === undefined ||
            Number(property.asking_price) <= 0
        )
    ) {
        throw new BadRequestError();
    }

    return true;
}
