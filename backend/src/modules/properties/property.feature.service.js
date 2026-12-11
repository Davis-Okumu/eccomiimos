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
    validatePropertySlug,
} from './property.validation.js';

import {
    lockActivePropertyType,
} from './property.catalogue.repository.js';

import {
    lockPropertyForMutation,
} from './property.mutation.repository.js';

import {
    findPublicPropertyBySlug,
} from './property.repository.js';

import {
    normalizeFeatureValue,
    assertRequiredFeatures,
} from './property.feature.policy.js';

import {
    validateFeatureDefinition,
    validateFeatureReplacement,
} from './property.feature.validation.js';

import {
    listFeatureDefinitions,
    insertFeatureDefinition,
    lockApplicableFeatureDefinitions,
    listAssignedFeatures,
    replaceAssignedFeatures,
    listPublicAssignedFeatures,
} from './property.feature.repository.js';

const transactionOptions = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

function assertEditable(property, rowVersion) {
    if (!property) {
        throw new NotFoundError();
    }

    if (
        property.status !== 'draft' ||
        property.visibility !== 'private' ||
        property.archived_at !== null
    ) {
        throw new BadRequestError(
            'Only private drafts support feature editing.',
        );
    }

    if (property.row_version !== rowVersion) {
        throw new BadRequestError(
            'Property has changed. Reload before editing.',
        );
    }
}

export function createPropertyFeatureAdminService({
    authorizeAdministrator,
    permissions,
} = {}) {
    if (
        typeof authorizeAdministrator !== 'function' ||
        !permissions ||
        typeof permissions.readDefinitions !== 'string' ||
        typeof permissions.createDefinition !== 'string'
    ) {
        throw new TypeError(
            'Trusted feature authorization configuration required.',
        );
    }

    const definitionPermissions = Object.freeze({
        read: permissions.readDefinitions,
        create: permissions.createDefinition,
    });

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
        async listDefinitions(context) {
            await authorize(
                context,
                definitionPermissions.read,
            );

            return listFeatureDefinitions();
        },

        async createDefinition(context, input) {
            await authorize(
                context,
                definitionPermissions.create,
            );

            const definition = validateFeatureDefinition(input);

            /*
             * Introducing a required feature could invalidate
             * already published properties. Required-feature
             * activation must use publication reconciliation.
             */
            if (definition.isRequired) {
                throw new BadRequestError(
                    'Required features need publication reconciliation.',
                );
            }

            return withTransaction(async (connection) => {
                let typeId = null;

                if (definition.propertyTypeId !== null) {
                    const type = await lockActivePropertyType(
                        definition.propertyTypeId,
                        connection,
                    );

                    if (!type) {
                        throw new NotFoundError();
                    }

                    typeId = type.id;
                }

                const publicId = await insertFeatureDefinition(
                    definition,
                    typeId,
                    connection,
                );

                return { publicId };
            }, transactionOptions);
        },

        async getAssignments(context, publicId) {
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
                    features: await listAssignedFeatures(
                        property.id,
                        connection,
                    ),
                };
            }, transactionOptions);
        },

        async replaceAssignments(context, publicId, input) {
            const administratorId = await authorize(
                context,
                'properties.update',
            );

            const id = validatePropertyPublicId(publicId);
            const mutation = validateFeatureReplacement(input);

            return withTransaction(async (connection) => {
                const property = await lockPropertyForMutation(
                    id,
                    connection,
                );

                assertEditable(property, mutation.rowVersion);

                const definitions =
                    await lockApplicableFeatureDefinitions(
                        property.property_type_id,
                        connection,
                    );

                const lookup = new Map(
                    definitions.map((definition) => [
                        definition.public_id,
                        definition,
                    ]),
                );

                const assignments = mutation.features.map(
                    (item) => {
                        const definition = lookup.get(
                            item.featureId,
                        );

                        if (!definition) {
                            throw new BadRequestError(
                                'Feature is inactive or incompatible.',
                            );
                        }

                        return {
                            featureId: definition.id,
                            value: normalizeFeatureValue(
                                definition,
                                item.value,
                            ),
                        };
                    },
                );

                assignments.sort((a, b) => {
                    const left = BigInt(a.featureId);
                    const right = BigInt(b.featureId);

                    return left < right ? -1 :
                        left > right ? 1 : 0;
                });

                await replaceAssignedFeatures({
                    propertyId: property.id,
                    expectedVersion: mutation.rowVersion,
                    administratorId,
                    assignments,
                }, connection);

                return {
                    propertyId: id,
                    rowVersion: (
                        BigInt(mutation.rowVersion) + 1n
                    ).toString(),
                    features: await listAssignedFeatures(
                        property.id,
                        connection,
                    ),
                };
            }, transactionOptions);
        },
    });
}

export async function getPublicPropertyFeatures(slug) {
    const normalizedSlug = validatePropertySlug(slug);

    return withTransaction(async (connection) => {
        const property = await findPublicPropertyBySlug(
            normalizedSlug,
            connection,
        );

        if (!property) {
            throw new NotFoundError();
        }

        return listPublicAssignedFeatures(
            normalizedSlug,
            connection,
        );
    }, {
        isolationLevel:
            TRANSACTION_ISOLATION_LEVELS.REPEATABLE_READ,
    });
}

/*
 * Publication integration must call this function
 * while holding the property row lock.
 */
export async function assertPropertyFeatureReadiness(
    property,
    connection,
) {
    const definitions = await lockApplicableFeatureDefinitions(
        property.property_type_id,
        connection,
    );

    const assigned = await listAssignedFeatures(
        property.id,
        connection,
    );

    const lookup = new Map(
        definitions.map((definition) => [
            definition.public_id,
            definition,
        ]),
    );

    const validated = [];

    for (const item of assigned) {
        const definition = lookup.get(item.feature_id);

        if (!definition) {
            throw new BadRequestError(
                'Incompatible feature assignment.',
            );
        }

        let value;

        switch (definition.value_type) {
            case 'text':
            case 'select':
                value = item.value_text;
                break;

            case 'number':
                value = item.value_number;
                break;

            case 'boolean':
                if (
                    item.value_boolean !== 0 &&
                    item.value_boolean !== 1
                ) {
                    throw new BadRequestError(
                        'Invalid stored Boolean feature.',
                    );
                }

                value = item.value_boolean === 1;
                break;

            case 'multi_select':
                value = typeof item.value_json === 'string'
                    ? JSON.parse(item.value_json)
                    : item.value_json;
                break;

            default:
                throw new BadRequestError(
                    'Unsupported feature value type.',
                );
        }

        normalizeFeatureValue(definition, value);

        validated.push({
            featureId: definition.id,
        });
    }

    assertRequiredFeatures(definitions, validated);

    return true;
}
