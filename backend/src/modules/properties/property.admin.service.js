import {
    withTransaction,
} from '../../database/index.js';

import {
    NotFoundError,
} from '../../errors/not-found.error.js';

import {
    validatePropertyDraft,
    validatePropertyPublicId,
    validateAdminPropertyFilters,
} from './property.validation.js';

import {
    listAdminProperties,
    findAdminProperty,
    insertPropertyDraft,
} from './property.repository.js';

import {
    lockActivePropertyType,
    lockActivePropertyLocation,
} from './property.catalogue.repository.js';

/*
 * Internal service factory.
 *
 * The central administrator authorization adapter must
 * supply a trusted authorization function before this
 * service can be connected to HTTP controllers.
 *
 * No default permissive authorization is provided.
 */
export function createPropertyAdminService({
    authorizeAdministrator,
} = {}) {
    if (typeof authorizeAdministrator !== 'function') {
        throw new TypeError(
            'Administrator authorization adapter is required.',
        );
    }

    async function authorize(context, permission) {
        const actor = await authorizeAdministrator(
            context,
            permission,
            { requiredScope: 'all' },
        );

        const id = actor?.administratorId;

        if (
            !(
                (typeof id === 'string' &&
                    /^[1-9][0-9]{0,19}$/.test(id)) ||
                (Number.isSafeInteger(id) && id > 0)
            )
        ) {
            throw new TypeError(
                'Invalid authorized administrator identity.',
            );
        }

        return String(id);
    }

    return Object.freeze({
        async list(context, input = {}) {
            await authorize(context, 'properties.read');

            return listAdminProperties(
                validateAdminPropertyFilters(input),
            );
        },

        async get(context, publicId) {
            await authorize(context, 'properties.read');

            const property = await findAdminProperty(
                validatePropertyPublicId(publicId),
            );

            if (!property) {
                throw new NotFoundError();
            }

            return property;
        },

        async createDraft(context, input) {
            const administratorId = await authorize(
                context,
                'properties.create',
            );

            const draft = validatePropertyDraft(input);

            return withTransaction(async (connection) => {
                const type = await lockActivePropertyType(
                    draft.propertyTypeId,
                    connection,
                );

                const location = await lockActivePropertyLocation(
                    draft.locationId,
                    connection,
                );

                if (!type || !location) {
                    throw new NotFoundError();
                }

                const publicId = await insertPropertyDraft(
                    draft,
                    {
                        propertyTypeId: type.id,
                        locationId: location.id,
                    },
                    administratorId,
                    connection,
                );

                const property = await findAdminProperty(
                    publicId,
                    connection,
                );

                if (!property) {
                    throw new Error('Created property not found.');
                }

                return property;
            });
        },
    });
}
