import { Router } from 'express';

import {
    searchPublicProperties,
    getPublicProperty,
    getPublicPropertyCatalogue,
    getPublicPropertyFeatureDefinitions,
} from './property.public.service.js';

import {
    getFeaturedProperties,
    getRecentlyPublishedProperties,
    getAvailableProperties,
    getRelatedProperties,
} from './property.discovery.service.js';

import {
    getPublicPropertyFeatures,
} from './property.feature.service.js';

import {
    normalizePublicPropertyQuery,
    normalizeDiscoveryQuery,
} from './property.http.validation.js';

import {
    propertyController,
} from './property.http.controller.js';

export function createPublicPropertyRouter() {
    const router = Router();

    router.get(
        '/',
        propertyController((req) =>
            searchPublicProperties(
                normalizePublicPropertyQuery(req.query),
            ),
        ),
    );

    router.get(
        '/catalogue',
        propertyController(() =>
            getPublicPropertyCatalogue(),
        ),
    );

    router.get(
        '/catalogue/types/:typeId/features',
        propertyController((req) =>
            getPublicPropertyFeatureDefinitions(
                req.params.typeId,
            ),
        ),
    );

    router.get(
        '/featured',
        propertyController((req) =>
            getFeaturedProperties(
                normalizeDiscoveryQuery(req.query).limit,
            ),
        ),
    );

    router.get(
        '/recent',
        propertyController((req) =>
            getRecentlyPublishedProperties(
                normalizeDiscoveryQuery(req.query).limit,
            ),
        ),
    );

    router.get(
        '/available',
        propertyController((req) =>
            getAvailableProperties(
                normalizeDiscoveryQuery(req.query).limit,
            ),
        ),
    );

    router.get(
        '/:slug/related',
        propertyController((req) =>
            getRelatedProperties(
                req.params.slug,
                normalizeDiscoveryQuery(req.query).limit,
            ),
        ),
    );

    router.get(
        '/:slug/features',
        propertyController((req) =>
            getPublicPropertyFeatures(req.params.slug),
        ),
    );

    router.get(
        '/:slug',
        propertyController((req) =>
            getPublicProperty(req.params.slug),
        ),
    );

    return router;
}

export default createPublicPropertyRouter;
