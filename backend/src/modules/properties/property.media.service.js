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
    validatePropertyMediaPublicId,
    validatePropertyMediaReplacement,
    isPropertyMediaMimeAllowed,
    isPrivatePropertyMediaRole,
    isPublicPropertyMediaRole,
} from './property.media.validation.js';

import {
    listPropertyMediaAssociations,
    lockPropertyMediaAsset,
    replacePropertyMediaAssociations,
    incrementPropertyMediaVersion,
    listPublicPropertyMediaAssociations,
} from './property.media.repository.js';

const transactionOptions = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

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
            'Media editing requires a private property draft.',
        );
    }

    if (property.row_version !== expectedVersion) {
        throw new BadRequestError(
            'Property has changed. Reload before editing.',
        );
    }
}

function normalizeAdministratorId(value) {
    const validString =
        typeof value === 'string' &&
        /^[1-9][0-9]{0,19}$/.test(value);

    const validNumber =
        Number.isSafeInteger(value) && value > 0;

    if (
        !(validString || validNumber) ||
        BigInt(value) > 18446744073709551615n
    ) {
        throw new TypeError('Invalid administrator identity.');
    }

    return String(value);
}

function assertAttachableMedia(media, attachment) {
    if (!media) {
        throw new NotFoundError();
    }

    if (
        media.status !== 'active' ||
        media.archived_at !== null ||
        media.uploaded_by_client_id !== null ||
        media.uploaded_by_admin_id === null
    ) {
        throw new BadRequestError(
            'Media is not eligible for property attachment.',
        );
    }

    if (
        typeof media.size_bytes !== 'string' ||
        !/^[1-9][0-9]{0,19}$/.test(media.size_bytes)
    ) {
        throw new BadRequestError(
            'Media file is empty or invalid.',
        );
    }

    if (!isPropertyMediaMimeAllowed(
        attachment.role,
        media.mime_type,
    )) {
        throw new BadRequestError(
            'Media type is incompatible with its assigned role.',
        );
    }

    if (
        isPrivatePropertyMediaRole(attachment.role) &&
        media.visibility !== 'private'
    ) {
        throw new BadRequestError(
            'Private documents require private media.',
        );
    }

    if (
        isPublicPropertyMediaRole(attachment.role) &&
        media.visibility !== 'public'
    ) {
        throw new BadRequestError(
            'Gallery assets require approved public media.',
        );
    }
}

function mapAttachment(row) {
    return {
        mediaId: row.media_id,
        role: row.media_role,
        sortOrder: Number(row.sort_order),
        isPrimary: Number(row.is_primary) === 1,
        mimeType: row.mime_type,
        sizeBytes: row.size_bytes ?? null,
        width: row.width ?? null,
        height: row.height ?? null,
        altText: row.alt_text ?? null,
        caption: row.caption ?? null,
    };
}

function mapAdminAttachment(row) {
    return {
        ...mapAttachment(row),
        visibility: row.visibility,
        status: row.status,
        archivedAt: row.archived_at,
    };
}

export function createPropertyMediaAdminService({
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

        return normalizeAdministratorId(
            actor?.administratorId,
        );
    }

    return Object.freeze({
        async list(context, propertyPublicId) {
            await authorize(context, 'properties.read');

            const publicId = validatePropertyMediaPublicId(
                propertyPublicId,
            );

            return withTransaction(async (connection) => {
                const property = await lockPropertyForMutation(
                    publicId,
                    connection,
                );

                assertProperty(property);

                const rows = await listPropertyMediaAssociations(
                    property.id,
                    connection,
                );

                if (rows.length > 100) {
                    throw new Error(
                        'Property media collection exceeds its limit.',
                    );
                }

                return {
                    propertyId: publicId,
                    propertyRowVersion: property.row_version,
                    attachments: rows.map(mapAdminAttachment),
                };
            }, transactionOptions);
        },

        async replace(context, propertyPublicId, input) {
            const administratorId = await authorize(
                context,
                'properties.update',
            );

            const publicId = validatePropertyMediaPublicId(
                propertyPublicId,
            );

            const mutation =
                validatePropertyMediaReplacement(input);

            return withTransaction(async (connection) => {
                const property = await lockPropertyForMutation(
                    publicId,
                    connection,
                );

                assertEditableProperty(
                    property,
                    mutation.propertyRowVersion,
                );

                // Acquire media locks in deterministic order.
                // Preserve the administrator's requested gallery order.
                const ordered = [...mutation.attachments]
                    .sort((a, b) =>
                        a.mediaId.localeCompare(b.mediaId)
                    );

                const resolved = new Map();

                for (const attachment of ordered) {
                    const media = await lockPropertyMediaAsset(
                        attachment.mediaId,
                        connection,
                    );

                    assertAttachableMedia(media, attachment);

                    resolved.set(
                        attachment.mediaId,
                        media.id,
                    );
                }

                const attachments = mutation.attachments.map(
                    (attachment) => ({
                        internalMediaId: resolved.get(
                            attachment.mediaId,
                        ),
                        role: attachment.role,
                        isPrimary: attachment.isPrimary,
                    }),
                );

                await replacePropertyMediaAssociations(
                    property.id,
                    attachments,
                    connection,
                );

                await incrementPropertyMediaVersion({
                    propertyId: property.id,
                    expectedVersion: mutation.propertyRowVersion,
                    administratorId,
                }, connection);

                const rows = await listPropertyMediaAssociations(
                    property.id,
                    connection,
                );

                if (rows.length !== attachments.length) {
                    throw new Error(
                        'Property media replacement is inconsistent.',
                    );
                }

                return {
                    propertyId: publicId,
                    propertyRowVersion: (
                        BigInt(mutation.propertyRowVersion) + 1n
                    ).toString(),
                    attachments: rows.map(mapAdminAttachment),
                };
            }, transactionOptions);
        },
    });
}

export async function getPublicPropertyMedia(propertyPublicId) {
    const publicId = validatePropertyMediaPublicId(
        propertyPublicId,
    );

    const rows = await listPublicPropertyMediaAssociations(
        publicId,
    );

    return rows
        .filter((row) =>
            isPublicPropertyMediaRole(row.media_role) &&
            isPropertyMediaMimeAllowed(
                row.media_role,
                row.mime_type,
            )
        )
        .map(mapAttachment);
}
