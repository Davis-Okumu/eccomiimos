import { Router } from 'express';

import {
    normalizeAdminPropertyQuery,
    normalizePropertyQuery,
} from './property.http.validation.js';

import {
    assertPropertyService,
    assertPropertyFunction,
    installPrivatePropertyProtection,
    createContextualPropertyController,
} from './property.http.controller.js';

export function createAdminPropertyRouter({
    security,
    getContext,
    propertyService,
    mutationService,
    featureService,
    unitService,
    lifecycleService,
    mediaService,
    catalogueService,
    engagementReportingService,
} = {}) {
    assertPropertyFunction(
        getContext,
        'administrator request context',
    );

    assertPropertyService(
        propertyService,
        ['list', 'get', 'createDraft'],
        'administrator property',
    );

    assertPropertyService(
        mutationService,
        [
            'replaceDraft',
            'getAmenities',
            'replaceAmenities',
            'getPriceHistory',
        ],
        'property mutations',
    );

    assertPropertyService(
        featureService,
        [
            'listDefinitions',
            'createDefinition',
            'getAssignments',
            'replaceAssignments',
        ],
        'property features',
    );

    assertPropertyService(
        unitService,
        ['list', 'get', 'create', 'replace', 'priceHistory'],
        'property units',
    );

    assertPropertyService(
        lifecycleService,
        ['publish', 'unpublish'],
        'property lifecycle',
    );

    assertPropertyService(
        mediaService,
        ['list', 'replace'],
        'property media',
    );

    assertPropertyService(
        catalogueService,
        ['list', 'get', 'create', 'update'],
        'property catalogue',
    );

    assertPropertyService(
        engagementReportingService,
        [
            'getPropertyFavouriteMetrics',
            'getSavedSearchMetrics',
        ],
        'property engagement reporting',
    );

    const router = Router();

    installPrivatePropertyProtection(
        router,
        security,
    );

    function controller(operation, options) {
        return createContextualPropertyController(
            getContext,
            operation,
            options,
        );
    }

    router.get(
        '/',
        controller((context, req) =>
            propertyService.list(
                context,
                normalizeAdminPropertyQuery(req.query),
            ),
        ),
    );

    router.post(
        '/',
        controller(
            (context, req) =>
                propertyService.createDraft(
                    context,
                    req.body,
                ),
            { status: 201 },
        ),
    );

    router.get(
        '/feature-definitions',
        controller((context) =>
            featureService.listDefinitions(context),
        ),
    );

    router.post(
        '/feature-definitions',
        controller(
            (context, req) =>
                featureService.createDefinition(
                    context,
                    req.body,
                ),
            { status: 201 },
        ),
    );

    router.get(
        '/catalogue/:kind',
        controller((context, req) =>
            catalogueService.list(
                context,
                req.params.kind,
                normalizePropertyQuery(req.query),
            ),
        ),
    );

    router.post(
        '/catalogue/:kind',
        controller(
            (context, req) =>
                catalogueService.create(
                    context,
                    req.params.kind,
                    req.body,
                ),
            { status: 201 },
        ),
    );

    router.get(
        '/catalogue/:kind/:entryId',
        controller((context, req) =>
            catalogueService.get(
                context,
                req.params.kind,
                req.params.entryId,
            ),
        ),
    );

    router.put(
        '/catalogue/:kind/:entryId',
        controller((context, req) =>
            catalogueService.update(
                context,
                req.params.kind,
                req.params.entryId,
                req.body,
            ),
        ),
    );

    router.get(
        '/reporting/saved-searches',
        controller((context) =>
            engagementReportingService.getSavedSearchMetrics(
                context,
            ),
        ),
    );

    router.get(
        '/:propertyId',
        controller((context, req) =>
            propertyService.get(
                context,
                req.params.propertyId,
            ),
        ),
    );

    router.put(
        '/:propertyId',
        controller((context, req) =>
            mutationService.replaceDraft(
                context,
                req.params.propertyId,
                req.body,
            ),
        ),
    );

    router.get(
        '/:propertyId/amenities',
        controller((context, req) =>
            mutationService.getAmenities(
                context,
                req.params.propertyId,
            ),
        ),
    );

    router.put(
        '/:propertyId/amenities',
        controller((context, req) =>
            mutationService.replaceAmenities(
                context,
                req.params.propertyId,
                req.body,
            ),
        ),
    );

    router.get(
        '/:propertyId/price-history',
        controller((context, req) =>
            mutationService.getPriceHistory(
                context,
                req.params.propertyId,
            ),
        ),
    );

    router.get(
        '/:propertyId/features',
        controller((context, req) =>
            featureService.getAssignments(
                context,
                req.params.propertyId,
            ),
        ),
    );

    router.put(
        '/:propertyId/features',
        controller((context, req) =>
            featureService.replaceAssignments(
                context,
                req.params.propertyId,
                req.body,
            ),
        ),
    );

    router.get(
        '/:propertyId/units',
        controller((context, req) =>
            unitService.list(
                context,
                req.params.propertyId,
                normalizePropertyQuery(req.query),
            ),
        ),
    );

    router.post(
        '/:propertyId/units',
        controller(
            (context, req) =>
                unitService.create(
                    context,
                    req.params.propertyId,
                    req.body,
                ),
            { status: 201 },
        ),
    );

    router.get(
        '/:propertyId/units/:unitId',
        controller((context, req) =>
            unitService.get(
                context,
                req.params.propertyId,
                req.params.unitId,
            ),
        ),
    );

    router.post(
        '/:propertyId/publish',
        controller((context, req) =>
            lifecycleService.publish(
                context,
                req.params.propertyId,
                req.body,
            ),
        ),
    );

    router.post(
        '/:propertyId/unpublish',
        controller((context, req) =>
            lifecycleService.unpublish(
                context,
                req.params.propertyId,
                req.body,
            ),
        ),
    );

    router.put(
        '/:propertyId/units/:unitId',
        controller((context, req) =>
            unitService.replace(
                context,
                req.params.propertyId,
                req.params.unitId,
                req.body,
            ),
        ),
    );

    router.get(
        '/:propertyId/units/:unitId/price-history',
        controller((context, req) =>
            unitService.priceHistory(
                context,
                req.params.propertyId,
                req.params.unitId,
            ),
        ),
    );

    router.get(
        '/:propertyId/media',
        controller((context, req) =>
            mediaService.list(
                context,
                req.params.propertyId,
            ),
        ),
    );

    router.put(
        '/:propertyId/media',
        controller((context, req) =>
            mediaService.replace(
                context,
                req.params.propertyId,
                req.body,
            ),
        ),
    );

    router.get(
        '/:propertyId/reporting/favourites',
        controller((context, req) =>
            engagementReportingService.getPropertyFavouriteMetrics(
                context,
                req.params.propertyId,
            ),
        ),
    );

    return router;
}

export default createAdminPropertyRouter;
