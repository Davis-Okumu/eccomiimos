import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/index.js';

import {
    NotFoundError,
} from '../../errors/not-found.error.js';

import {
    BadRequestError,
} from '../../errors/validation.error.js';

import {
    validatePropertyPublicId,
} from './property.validation.js';

import {
    validatePropertyReplacement,
    validatePropertyAmenityReplacement,
} from './property.mutation.validation.js';

import {
    findAdminProperty,
} from './property.repository.js';

import {
    lockActivePropertyType,
    lockActivePropertyLocation,
} from './property.catalogue.repository.js';

import {
    lockPropertyForMutation,
    replacePropertyDraft,
    insertPropertyPriceHistory,
    lockActiveAmenity,
    replacePropertyAmenities,
    listPropertyAmenities,
    listPropertyPriceHistory,
} from './property.mutation.repository.js';

function decimalUnits(value) {
    if (value === null) {
        return null;
    }

    const [whole, fraction = ''] = String(value).split('.');

    return BigInt(whole) * 10000n +
        BigInt(fraction.padEnd(4, '0'));
}

function assertEditable(property, expectedVersion) {
    if (!property) {
        throw new NotFoundError();
    }

    if (
        property.archived_at !== null ||
        property.status !== 'draft' ||
        property.visibility !== 'private'
    ) {
        throw new BadRequestError(
            'Only private property drafts can be edited.',
        );
    }

    if (property.row_version !== expectedVersion) {
        throw new BadRequestError(
            'Property has changed. Reload before editing.',
        );
    }
}

export function createPropertyMutationService({
    authorizeAdministrator,
} = {}) {
    if (typeof authorizeAdministrator !== 'function') {
        throw new TypeError(
            'Administrator authorization adapter required.',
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
            ) ||
            BigInt(id) > 18446744073709551615n
        ) {
            throw new TypeError(
                'Invalid authorized administrator identity.',
            );
        }

        return String(id);
    }

    return Object.freeze({
        async replaceDraft(context, publicId, input) {
            const administratorId = await authorize(
                context,
                'properties.update',
            );

            const id = validatePropertyPublicId(publicId);
            const mutation = validatePropertyReplacement(input);

            return withTransaction(async (connection) => {
                const current = await lockPropertyForMutation(
                    id,
                    connection,
                );

                assertEditable(current, mutation.rowVersion);

                const draft = mutation.property;

                /*
                 * Price history has a non-null new_price column.
                 * Prevent removing a previously recorded price
                 * until explicit price-withdrawal semantics exist.
                 */
                if (
                    current.asking_price !== null &&
                    draft.askingPrice === null
                ) {
                    throw new BadRequestError(
                        'An existing price cannot be removed.',
                    );
                }

                /*
                 * Existing history stores only one currency.
                 * Prevent ambiguous cross-currency price history.
                 */
                if (
                    current.asking_price !== null &&
                    current.currency !== draft.currency
                ) {
                    throw new BadRequestError(
                        'Currency cannot change after pricing.',
                    );
                }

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

                /*
                 * Changing a property type could invalidate
                 * existing feature assignments. Keep the type
                 * stable until feature reconciliation is installed.
                 */
                if (
                    String(type.id) !==
                    String(current.property_type_id)
                ) {
                    throw new BadRequestError(
                        'Property type changes require feature reconciliation.',
                    );
                }

                await replacePropertyDraft({
                    propertyId: current.id,
                    expectedVersion: mutation.rowVersion,
                    administratorId,
                    input: draft,
                    relations: {
                        propertyTypeId: type.id,
                        locationId: location.id,
                    },
                }, connection);

                const changed =
                    decimalUnits(current.asking_price) !==
                    decimalUnits(draft.askingPrice);

                if (changed && draft.askingPrice !== null) {
                    await insertPropertyPriceHistory({
                        propertyId: current.id,
                        previousPrice: current.asking_price,
                        newPrice: draft.askingPrice,
                        currency: draft.currency,
                        administratorId,
                        reason: mutation.reason,
                    }, connection);
                }

                const property = await findAdminProperty(
                    id,
                    connection,
                );

                if (!property) {
                    throw new Error('Updated property not found.');
                }

                return property;
            }, {
                isolationLevel:
                    TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
            });
        },

        async replaceAmenities(context, publicId, input) {
            const administratorId = await authorize(
                context,
                'properties.update',
            );

            const id = validatePropertyPublicId(publicId);

            const mutation =
                validatePropertyAmenityReplacement(input);

            return withTransaction(async (connection) => {
                const current = await lockPropertyForMutation(
                    id,
                    connection,
                );

                assertEditable(current, mutation.rowVersion);

                const ordered = [...mutation.amenities]
                    .sort((a, b) =>
                        a.amenityId.localeCompare(b.amenityId),
                    );

                const resolved = [];

                for (const item of ordered) {
                    const amenity = await lockActiveAmenity(
                        item.amenityId,
                        connection,
                    );

                    if (!amenity) {
                        throw new NotFoundError();
                    }

                    resolved.push({
                        id: amenity.id,
                        details: item.details,
                    });
                }

                await replacePropertyAmenities({
                    propertyId: current.id,
                    expectedVersion: mutation.rowVersion,
                    administratorId,
                    amenities: resolved,
                }, connection);

                return {
                    propertyId: id,
                    rowVersion: (
                        BigInt(mutation.rowVersion) + 1n
                    ).toString(),
                    amenities: await listPropertyAmenities(
                        current.id,
                        connection,
                    ),
                };
            }, {
                isolationLevel:
                    TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
            });
        },

        async getAmenities(context, publicId) {
            await authorize(context, 'properties.read');

            const id = validatePropertyPublicId(publicId);

            return withTransaction(async (connection) => {
                const property = await lockPropertyForMutation(
                    id,
                    connection,
                );

                if (!property) {
                    throw new NotFoundError();
                }

                return {
                    propertyId: id,
                    rowVersion: property.row_version,
                    amenities: await listPropertyAmenities(
                        property.id,
                        connection,
                    ),
                };
            });
        },

        async getPriceHistory(context, publicId) {
            await authorize(context, 'properties.read');

            const id = validatePropertyPublicId(publicId);

            return withTransaction(async (connection) => {
                const property = await lockPropertyForMutation(
                    id,
                    connection,
                );

                if (!property) {
                    throw new NotFoundError();
                }

                return listPropertyPriceHistory(
                    property.id,
                    connection,
                );
            });
        },
    });
}
