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
    CATALOGUE_KIND,
    validateCatalogueKind,
    validateCataloguePublicId,
    validateCatalogueCreate,
    validateCatalogueUpdate,
    validateCatalogueFilters,
} from './property.catalogue.validation.js';

import {
    listCatalogueEntries,
    findCatalogueEntry,
    lockCatalogueEntry,
    insertCatalogueEntry,
    updateCatalogueMetadata,
} from './property.catalogue.admin.repository.js';

const transactionOptions = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

function normalizePermissions(permissions) {
    const result = {};

    for (const kind of Object.values(CATALOGUE_KIND)) {
        const entry = permissions?.[kind];

        if (
            !entry ||
            typeof entry.read !== 'string' ||
            typeof entry.create !== 'string' ||
            typeof entry.update !== 'string' ||
            !entry.read.trim() ||
            !entry.create.trim() ||
            !entry.update.trim()
        ) {
            throw new TypeError(
                'Complete catalogue permissions required.',
            );
        }

        result[kind] = Object.freeze({
            read: entry.read,
            create: entry.create,
            update: entry.update,
        });
    }

    return Object.freeze(result);
}

function assertActor(actor) {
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
}

function assertActiveRelation(relation) {
    if (!relation) {
        throw new NotFoundError();
    }

    if (Number(relation.is_active) !== 1) {
        throw new BadRequestError(
            'The selected catalogue relation is inactive.',
        );
    }
}

export function createPropertyCatalogueAdminService({
    authorizeAdministrator,
    permissions,
} = {}) {
    if (typeof authorizeAdministrator !== 'function') {
        throw new TypeError(
            'Trusted administrator authorization required.',
        );
    }

    const permissionMap = normalizePermissions(permissions);

    async function authorize(context, kind, operation) {
        const actor = await authorizeAdministrator(
            context,
            permissionMap[kind][operation],
            { requiredScope: 'all' },
        );

        assertActor(actor);
    }

    return Object.freeze({
        async list(context, kind, input = {}) {
            const normalizedKind = validateCatalogueKind(kind);

            await authorize(
                context,
                normalizedKind,
                'read',
            );

            return listCatalogueEntries(
                normalizedKind,
                validateCatalogueFilters(input),
            );
        },

        async get(context, kind, publicId) {
            const normalizedKind = validateCatalogueKind(kind);

            await authorize(
                context,
                normalizedKind,
                'read',
            );

            const entry = await findCatalogueEntry(
                normalizedKind,
                validateCataloguePublicId(publicId),
            );

            if (!entry) {
                throw new NotFoundError();
            }

            return entry;
        },

        async create(context, kind, input) {
            const normalizedKind = validateCatalogueKind(kind);

            await authorize(
                context,
                normalizedKind,
                'create',
            );

            const value = validateCatalogueCreate(
                normalizedKind,
                input,
            );

            return withTransaction(async (connection) => {
                let relationId = null;

                if (
                    normalizedKind === 'property_type' &&
                    value.parentId !== null
                ) {
                    const parent = await lockCatalogueEntry(
                        'property_type',
                        value.parentId,
                        connection,
                    );

                    assertActiveRelation(parent);
                    relationId = parent.id;
                }

                if (normalizedKind === 'amenity') {
                    const category = await lockCatalogueEntry(
                        'amenity_category',
                        value.categoryId,
                        connection,
                    );

                    assertActiveRelation(category);
                    relationId = category.id;
                }

                const publicId = await insertCatalogueEntry(
                    normalizedKind,
                    value,
                    relationId,
                    connection,
                );

                const entry = await findCatalogueEntry(
                    normalizedKind,
                    publicId,
                    connection,
                );

                if (!entry) {
                    throw new Error(
                        'Created catalogue entry not found.',
                    );
                }

                return entry;
            }, transactionOptions);
        },

        async update(context, kind, publicId, input) {
            const normalizedKind = validateCatalogueKind(kind);

            await authorize(
                context,
                normalizedKind,
                'update',
            );

            const id = validateCataloguePublicId(publicId);

            const value = validateCatalogueUpdate(
                normalizedKind,
                input,
            );

            return withTransaction(async (connection) => {
                const current = await lockCatalogueEntry(
                    normalizedKind,
                    id,
                    connection,
                );

                if (!current) {
                    throw new NotFoundError();
                }

                await updateCatalogueMetadata(
                    normalizedKind,
                    current.id,
                    value,
                    connection,
                );

                const entry = await findCatalogueEntry(
                    normalizedKind,
                    id,
                    connection,
                );

                if (!entry) {
                    throw new Error(
                        'Updated catalogue entry not found.',
                    );
                }

                return entry;
            }, transactionOptions);
        },
    });
}
