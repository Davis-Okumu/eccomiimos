import { Router } from 'express';

import {
    createSavedSearchExecutionService,
} from './property.discovery.service.js';

import {
    normalizePropertyPaginationQuery,
} from './property.http.validation.js';

import {
    assertPropertyService,
    assertPropertyFunction,
    installPrivatePropertyProtection,
    createContextualPropertyController,
} from './property.http.controller.js';

export function createClientPropertyRouter({
    security,
    getContext,
    engagementService,
} = {}) {
    assertPropertyFunction(
        getContext,
        'client request context',
    );

    assertPropertyService(
        engagementService,
        [
            'listFavourites',
            'getFavouriteStatus',
            'addFavourite',
            'removeFavourite',
            'listSavedSearches',
            'getSavedSearch',
            'createSavedSearch',
            'replaceSavedSearch',
            'updateSavedSearchPreferences',
            'deleteSavedSearch',
        ],
        'client property engagement',
    );

    const executionService =
        createSavedSearchExecutionService({
            engagementService,
        });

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
        '/favourites',
        controller((context, req) =>
            engagementService.listFavourites(
                context,
                normalizePropertyPaginationQuery(req.query),
            ),
        ),
    );

    router.get(
        '/favourites/:propertyId',
        controller((context, req) =>
            engagementService.getFavouriteStatus(
                context,
                req.params.propertyId,
            ),
        ),
    );

    router.put(
        '/favourites/:propertyId',
        controller((context, req) =>
            engagementService.addFavourite(
                context,
                req.params.propertyId,
            ),
        ),
    );

    router.delete(
        '/favourites/:propertyId',
        controller((context, req) =>
            engagementService.removeFavourite(
                context,
                req.params.propertyId,
            ),
        ),
    );

    router.get(
        '/saved-searches',
        controller((context, req) =>
            engagementService.listSavedSearches(
                context,
                normalizePropertyPaginationQuery(req.query),
            ),
        ),
    );

    router.post(
        '/saved-searches',
        controller(
            (context, req) =>
                engagementService.createSavedSearch(
                    context,
                    req.body,
                ),
            { status: 201 },
        ),
    );

    router.get(
        '/saved-searches/:searchId',
        controller((context, req) =>
            engagementService.getSavedSearch(
                context,
                req.params.searchId,
            ),
        ),
    );

    router.get(
        '/saved-searches/:searchId/results',
        controller((context, req) =>
            executionService.executeSavedSearch(
                context,
                req.params.searchId,
                normalizePropertyPaginationQuery(req.query),
            ),
        ),
    );

    router.put(
        '/saved-searches/:searchId',
        controller((context, req) =>
            engagementService.replaceSavedSearch(
                context,
                req.params.searchId,
                req.body,
            ),
        ),
    );

    router.patch(
        '/saved-searches/:searchId/preferences',
        controller((context, req) =>
            engagementService.updateSavedSearchPreferences(
                context,
                req.params.searchId,
                req.body,
            ),
        ),
    );

    router.delete(
        '/saved-searches/:searchId',
        controller((context, req) =>
            engagementService.deleteSavedSearch(
                context,
                req.params.searchId,
            ),
        ),
    );

    return router;
}

export default createClientPropertyRouter;
