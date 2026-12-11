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
    lockPropertyForMutation,
} from './property.mutation.repository.js';

import {
    validateUnitPublicId,
    validateUnitCreation,
    validateUnitReplacement,
    validateUnitList,
} from './property.unit.validation.js';

import {
    listPropertyUnits,
    findPropertyUnit,
    lockPropertyUnit,
    insertPropertyUnit,
    replacePropertyUnit,
    incrementPropertyUnitVersion,
    insertUnitPriceHistory,
    listUnitPriceHistory,
    hasUnitCommercialReferences,
} from './property.unit.repository.js';

const transactionOptions = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

function decimalUnits(value) {
    if (value === null) {
        return null;
    }

    const [whole, fraction = ''] = String(value).split('.');

    return BigInt(whole) * 10000n +
        BigInt(fraction.padEnd(4, '0'));
}

function assertProperty(property) {
    if (!property) {
        throw new NotFoundError();
    }
}

function assertEditableProperty(property, expectedVersion) {
    assertProperty(property);

    if (
        property.status !== 'draft' ||
        property.visibility !== 'private' ||
        property.archived_at !== null
    ) {
        throw new BadRequestError(
            'Units can only be edited in private drafts.',
        );
    }

    if (property.row_version !== expectedVersion) {
        throw new BadRequestError(
            'Property has changed. Reload before editing.',
        );
    }
}

function assertCurrency(property, unit) {
    if (property.currency !== unit.currency) {
        throw new BadRequestError(
            'Unit currency must match property currency.',
        );
    }
}

function assertUnit(unit) {
    if (!unit) {
        throw new NotFoundError();
    }
}

function nextVersion(value) {
    return (BigInt(value) + 1n).toString();
}

export function createPropertyUnitAdminService({
    authorizeAdministrator,
} = {}) {
    if (typeof authorizeAdministrator !== 'function') {
        throw new TypeError(
            'Trusted administrator authorization required.',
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
                'Invalid administrator identity.',
            );
        }

        return String(id);
    }

    return Object.freeze({
        async list(context, propertyPublicId, input = {}) {
            await authorize(context, 'properties.read');

            const id = validateUnitPublicId(propertyPublicId);
            const filters = validateUnitList(input);

            return withTransaction(async (connection) => {
                const property = await lockPropertyForMutation(
                    id,
                    connection,
                );

                assertProperty(property);

                return {
                    propertyId: id,
                    propertyRowVersion: property.row_version,
                    ...await listPropertyUnits(
                        property.id,
                        filters,
                        connection,
                    ),
                };
            }, transactionOptions);
        },

        async get(context, propertyPublicId, unitPublicId) {
            await authorize(context, 'properties.read');

            const propertyId = validateUnitPublicId(
                propertyPublicId,
            );

            const unitId = validateUnitPublicId(unitPublicId);

            return withTransaction(async (connection) => {
                const property = await lockPropertyForMutation(
                    propertyId,
                    connection,
                );

                assertProperty(property);

                const unit = await findPropertyUnit(
                    property.id,
                    unitId,
                    connection,
                );

                assertUnit(unit);

                return {
                    propertyId,
                    propertyRowVersion: property.row_version,
                    unit,
                };
            }, transactionOptions);
        },

        async create(context, propertyPublicId, input) {
            const administratorId = await authorize(
                context,
                'properties.update',
            );

            const propertyId = validateUnitPublicId(
                propertyPublicId,
            );

            const mutation = validateUnitCreation(input);

            return withTransaction(async (connection) => {
                const property = await lockPropertyForMutation(
                    propertyId,
                    connection,
                );

                assertEditableProperty(
                    property,
                    mutation.propertyRowVersion,
                );

                assertCurrency(property, mutation.unit);

                const publicId = await insertPropertyUnit(
                    property.id,
                    mutation.unit,
                    connection,
                );

                const unit = await lockPropertyUnit(
                    property.id,
                    publicId,
                    connection,
                );

                assertUnit(unit);

                if (mutation.unit.price !== null) {
                    await insertUnitPriceHistory({
                        propertyId: property.id,
                        unitId: unit.id,
                        previousPrice: null,
                        newPrice: mutation.unit.price,
                        currency: mutation.unit.currency,
                        administratorId,
                        reason: mutation.reason,
                    }, connection);
                }

                await incrementPropertyUnitVersion({
                    propertyId: property.id,
                    expectedVersion: mutation.propertyRowVersion,
                    administratorId,
                }, connection);

                const created = await findPropertyUnit(
                    property.id,
                    publicId,
                    connection,
                );

                assertUnit(created);

                return {
                    propertyId,
                    propertyRowVersion: nextVersion(
                        mutation.propertyRowVersion,
                    ),
                    unit: created,
                };
            }, transactionOptions);
        },

        async replace(
            context,
            propertyPublicId,
            unitPublicId,
            input,
        ) {
            const administratorId = await authorize(
                context,
                'properties.update',
            );

            const propertyId = validateUnitPublicId(
                propertyPublicId,
            );

            const unitId = validateUnitPublicId(unitPublicId);
            const mutation = validateUnitReplacement(input);

            return withTransaction(async (connection) => {
                const property = await lockPropertyForMutation(
                    propertyId,
                    connection,
                );

                assertEditableProperty(
                    property,
                    mutation.propertyRowVersion,
                );

                const current = await lockPropertyUnit(
                    property.id,
                    unitId,
                    connection,
                );

                assertUnit(current);

                if (
                    current.status !== 'active' ||
                    current.row_version !== mutation.unitRowVersion
                ) {
                    throw new BadRequestError(
                        'Unit is inactive or has changed.',
                    );
                }

                if (await hasUnitCommercialReferences(
                    property.id,
                    current.id,
                    connection,
                )) {
                    throw new BadRequestError(
                        'Unit has commercial transaction history.',
                    );
                }

                assertCurrency(property, mutation.unit);

                if (
                    current.price !== null &&
                    (
                        mutation.unit.price === null ||
                        current.currency !== mutation.unit.currency
                    )
                ) {
                    throw new BadRequestError(
                        'Existing unit price or currency cannot be removed.',
                    );
                }

                await replacePropertyUnit({
                    propertyId: property.id,
                    unitId: current.id,
                    expectedVersion: mutation.unitRowVersion,
                    input: mutation.unit,
                }, connection);

                if (
                    mutation.unit.price !== null &&
                    decimalUnits(current.price) !==
                        decimalUnits(mutation.unit.price)
                ) {
                    await insertUnitPriceHistory({
                        propertyId: property.id,
                        unitId: current.id,
                        previousPrice: current.price,
                        newPrice: mutation.unit.price,
                        currency: mutation.unit.currency,
                        administratorId,
                        reason: mutation.reason,
                    }, connection);
                }

                await incrementPropertyUnitVersion({
                    propertyId: property.id,
                    expectedVersion: mutation.propertyRowVersion,
                    administratorId,
                }, connection);

                const updated = await findPropertyUnit(
                    property.id,
                    unitId,
                    connection,
                );

                assertUnit(updated);

                return {
                    propertyId,
                    propertyRowVersion: nextVersion(
                        mutation.propertyRowVersion,
                    ),
                    unit: updated,
                };
            }, transactionOptions);
        },

        async priceHistory(
            context,
            propertyPublicId,
            unitPublicId,
        ) {
            await authorize(context, 'properties.read');

            const propertyId = validateUnitPublicId(
                propertyPublicId,
            );

            const unitId = validateUnitPublicId(unitPublicId);

            return withTransaction(async (connection) => {
                const property = await lockPropertyForMutation(
                    propertyId,
                    connection,
                );

                assertProperty(property);

                const unit = await lockPropertyUnit(
                    property.id,
                    unitId,
                    connection,
                );

                assertUnit(unit);

                return listUnitPriceHistory(
                    property.id,
                    unit.id,
                    connection,
                );
            }, transactionOptions);
        },
    });
}
