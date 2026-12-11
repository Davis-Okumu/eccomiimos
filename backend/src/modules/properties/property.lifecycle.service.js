import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/index.js';

import {
    PROPERTY_STATUS,
} from '../../constants/property.constants.js';

import {
    NotFoundError,
} from '../../errors/not-found.error.js';

import {
    BadRequestError,
} from '../../errors/validation.error.js';

import {
    assertPropertyTransition,
    assertPublishableProperty,
} from './property.policy.js';

import {
    isPropertyMediaMimeAllowed,
    isPublicPropertyMediaRole,
    isPrivatePropertyMediaRole,
} from './property.media.validation.js';

import {
    validateLifecyclePropertyId,
    validatePropertyLifecycleMutation,
} from './property.lifecycle.validation.js';

import {
    lockLifecycleProperty,
    lockPublicationCatalogue,
    lockPublicationMedia,
    persistPropertyPublication,
    persistPropertyUnpublication,
} from './property.lifecycle.repository.js';

const transactionOptions = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

function assertCurrent(property, expectedVersion) {
    if (!property) {
        throw new NotFoundError();
    }

    if (property.archived_at !== null) {
        throw new BadRequestError(
            'Archived properties cannot be published.',
        );
    }

    if (property.row_version !== expectedVersion) {
        throw new BadRequestError(
            'Property has changed. Reload before continuing.',
        );
    }
}

function normalizeAdministratorId(value) {
    const valid =
        (
            typeof value === 'string' &&
            /^[1-9][0-9]{0,19}$/.test(value)
        ) ||
        (
            Number.isSafeInteger(value) &&
            value > 0
        );

    if (
        !valid ||
        BigInt(value) > 18446744073709551615n
    ) {
        throw new TypeError(
            'Invalid authorized administrator identity.',
        );
    }

    return String(value);
}

function decimalUnits(value) {
    const text = String(value);

    if (!/^[0-9]{1,15}(?:\.[0-9]{1,4})?$/.test(text)) {
        throw new BadRequestError('Invalid property price.');
    }

    const [whole, fraction = ''] = text.split('.');

    return BigInt(whole) * 10000n +
        BigInt(fraction.padEnd(4, '0'));
}

function assertPricing(property) {
    const asking = property.asking_price === null
        ? null
        : decimalUnits(property.asking_price);

    const minimum = property.minimum_price === null
        ? null
        : decimalUnits(property.minimum_price);

    if (!/^[A-Z]{3}$/.test(property.currency)) {
        throw new BadRequestError('Invalid property currency.');
    }

    if (
        asking !== null &&
        asking <= 0n
    ) {
        throw new BadRequestError(
            'Property price must be positive.',
        );
    }

    if (
        Number(property.price_on_request) !== 1 &&
        asking === null
    ) {
        throw new BadRequestError(
            'A property price is required.',
        );
    }

    if (
        minimum !== null &&
        (
            minimum <= 0n ||
            asking === null ||
            minimum > asking
        )
    ) {
        throw new BadRequestError(
            'Invalid minimum property price.',
        );
    }

    if (
        property.listing_type === 'rent' &&
        !property.rental_period
    ) {
        throw new BadRequestError(
            'Rental period is required.',
        );
    }

    if (
        property.listing_type === 'sale' &&
        property.rental_period !== null
    ) {
        throw new BadRequestError(
            'Sale listings cannot have a rental period.',
        );
    }

    if (!['sale', 'rent'].includes(property.listing_type)) {
        throw new BadRequestError(
            'Unsupported listing type.',
        );
    }
}

function assertCatalogue(catalogue) {
    if (
        !catalogue.type ||
        !catalogue.location ||
        Number(catalogue.type.is_active) !== 1 ||
        Number(catalogue.location.is_active) !== 1
    ) {
        throw new BadRequestError(
            'Property type and location must be active.',
        );
    }
}

function assertMediaReadiness(rows) {
    if (rows.length > 100) {
        throw new BadRequestError(
            'Property media limit exceeded.',
        );
    }

    let primaryCount = 0;
    let galleryCount = 0;

    for (const row of rows) {
        const publicRole =
            isPublicPropertyMediaRole(row.media_role);

        const privateRole =
            isPrivatePropertyMediaRole(row.media_role);

        if (
            (!publicRole && !privateRole) ||
            row.status !== 'active' ||
            row.archived_at !== null ||
            row.uploaded_by_admin_id === null ||
            row.uploaded_by_client_id !== null ||
            !/^[1-9][0-9]{0,19}$/.test(row.size_bytes) ||
            !isPropertyMediaMimeAllowed(
                row.media_role,
                row.mime_type,
            )
        ) {
            throw new BadRequestError(
                'An attached media asset is invalid.',
            );
        }

        if (
            (publicRole && row.visibility !== 'public') ||
            (privateRole && row.visibility !== 'private')
        ) {
            throw new BadRequestError(
                'Media visibility is inconsistent.',
            );
        }

        if (row.media_role === 'gallery') {
            galleryCount++;
        }

        if (Number(row.is_primary) === 1) {
            if (row.media_role !== 'gallery') {
                throw new BadRequestError(
                    'Invalid primary media role.',
                );
            }

            primaryCount++;
        }
    }

    if (galleryCount < 1 || primaryCount !== 1) {
        throw new BadRequestError(
            'Publication requires one primary gallery image.',
        );
    }
}

export function createPropertyLifecycleAdminService({
    authorizeAdministrator,
    assertAdditionalPublicationReadiness,
    recordLifecycleAudit,
} = {}) {
    if (
        typeof authorizeAdministrator !== 'function' ||
        typeof assertAdditionalPublicationReadiness !== 'function' ||
        typeof recordLifecycleAudit !== 'function'
    ) {
        throw new TypeError(
            'Trusted authorization, readiness and audit adapters required.',
        );
    }

    async function authorize(context) {
        const actor = await authorizeAdministrator(
            context,
            'properties.publish',
            { requiredScope: 'all' },
        );

        return normalizeAdministratorId(
            actor?.administratorId,
        );
    }

    async function prepare(context, propertyId, input) {
        const administratorId = await authorize(context);

        return {
            administratorId,
            publicId: validateLifecyclePropertyId(propertyId),
            mutation: validatePropertyLifecycleMutation(input),
        };
    }

    return Object.freeze({
        async publish(context, propertyId, input) {
            const request = await prepare(
                context,
                propertyId,
                input,
            );

            return withTransaction(async (connection) => {
                const property = await lockLifecycleProperty(
                    request.publicId,
                    connection,
                );

                assertCurrent(
                    property,
                    request.mutation.rowVersion,
                );

                if (property.visibility !== 'private') {
                    throw new BadRequestError(
                        'Property is already publicly visible.',
                    );
                }

                if (property.status === PROPERTY_STATUS.DRAFT) {
                    assertPropertyTransition(
                        property.status,
                        PROPERTY_STATUS.AVAILABLE,
                    );
                } else if (
                    property.status !== PROPERTY_STATUS.AVAILABLE
                ) {
                    throw new BadRequestError(
                        'Property is not eligible for publication.',
                    );
                }

                assertPublishableProperty(property);

                if (
                    typeof property.description !== 'string' ||
                    !property.description.trim()
                ) {
                    throw new BadRequestError(
                        'Property description is required.',
                    );
                }

                assertPricing(property);

                const catalogue = await lockPublicationCatalogue(
                    property,
                    connection,
                );

                assertCatalogue(catalogue);

                const media = await lockPublicationMedia(
                    property.id,
                    connection,
                );

                assertMediaReadiness(media);

                // Required features, unit consistency and commercial
                // constraints must be checked by trusted composition.
                const ready =
                    await assertAdditionalPublicationReadiness(
                        {
                            property,
                            administratorId:
                                request.administratorId,
                        },
                        connection,
                    );

                if (ready !== true) {
                    throw new BadRequestError(
                        'Additional publication requirements are unmet.',
                    );
                }

                await persistPropertyPublication({
                    propertyId: property.id,
                    expectedVersion: request.mutation.rowVersion,
                    administratorId: request.administratorId,
                    currentStatus: property.status,
                    currentVisibility: property.visibility,
                }, connection);

                const updated = await lockLifecycleProperty(
                    request.publicId,
                    connection,
                );

                if (
                    !updated ||
                    updated.status !== PROPERTY_STATUS.AVAILABLE ||
                    updated.visibility !== 'public'
                ) {
                    throw new Error(
                        'Publication persistence verification failed.',
                    );
                }

                await recordLifecycleAudit({
                    authorizationContext: context,
                    action: 'publish',
                    administratorId: request.administratorId,
                    propertyId: request.publicId,
                    reason: request.mutation.reason,
                    previousStatus: property.status,
                    nextStatus: updated.status,
                    previousVisibility: property.visibility,
                    nextVisibility: updated.visibility,
                    rowVersion: updated.row_version,
                }, connection);

                return {
                    propertyId: request.publicId,
                    status: updated.status,
                    visibility: updated.visibility,
                    publishedAt: updated.published_at,
                    rowVersion: updated.row_version,
                };
            }, transactionOptions);
        },

        async unpublish(context, propertyId, input) {
            const request = await prepare(
                context,
                propertyId,
                input,
            );

            return withTransaction(async (connection) => {
                const property = await lockLifecycleProperty(
                    request.publicId,
                    connection,
                );

                assertCurrent(
                    property,
                    request.mutation.rowVersion,
                );

                if (
                    property.status !== PROPERTY_STATUS.AVAILABLE ||
                    property.visibility !== 'public'
                ) {
                    throw new BadRequestError(
                        'Only available public properties can be unpublished.',
                    );
                }

                await persistPropertyUnpublication({
                    propertyId: property.id,
                    expectedVersion: request.mutation.rowVersion,
                    administratorId: request.administratorId,
                }, connection);

                const updated = await lockLifecycleProperty(
                    request.publicId,
                    connection,
                );

                if (
                    !updated ||
                    updated.status !== PROPERTY_STATUS.AVAILABLE ||
                    updated.visibility !== 'private'
                ) {
                    throw new Error(
                        'Unpublication persistence verification failed.',
                    );
                }

                await recordLifecycleAudit({
                    authorizationContext: context,
                    action: 'unpublish',
                    administratorId: request.administratorId,
                    propertyId: request.publicId,
                    reason: request.mutation.reason,
                    previousStatus: property.status,
                    nextStatus: updated.status,
                    previousVisibility: property.visibility,
                    nextVisibility: updated.visibility,
                    rowVersion: updated.row_version,
                }, connection);

                return {
                    propertyId: request.publicId,
                    status: updated.status,
                    visibility: updated.visibility,
                    rowVersion: updated.row_version,
                };
            }, transactionOptions);
        },
    });
}
