import {
    queryOne,
} from '../../database/index.js';

import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    normalizePublicId,
    normalizeDatabaseId,
} from './commercial.policy.js';

import {
    assertCommercialTransaction,
} from './commercial.transaction.js';

import {
    CLEARANCE_TYPE,
    normalizeClearanceType,
    normalizeClearanceTarget,
} from './sale.evidence.policy.js';

function requireRecord(record) {
    if (!record) {
        throw new AuthorizationError();
    }

    return record;
}

function getResourceTable(type) {
    return normalizeClearanceType(type) ===
        CLEARANCE_TYPE.RESERVATION_CONVERSION
        ? 'property_reservations'
        : 'property_sales';
}

async function lockProperty(id, connection) {
    return requireRecord(
        await queryOne(
            `SELECT
                CAST(id AS CHAR) AS id,
                public_id,
                listing_type,
                status,
                archived_at,
                currency
             FROM properties
             WHERE id = ?
             FOR UPDATE`,
            [normalizeDatabaseId(id)],
            connection,
        ),
    );
}

async function lockResource(
    table,
    id,
    propertyId,
    connection,
) {
    return requireRecord(
        await queryOne(
            `SELECT
                CAST(id AS CHAR) AS id,
                public_id,
                CAST(property_id AS CHAR) AS property_id,
                CAST(client_id AS CHAR) AS client_id,
                CAST(property_unit_id AS CHAR)
                    AS property_unit_id,
                CAST(row_version AS CHAR) AS row_version,
                status,
                currency
             FROM ${table}
             WHERE id = ?
               AND property_id = ?
             FOR UPDATE`,
            [
                normalizeDatabaseId(id),
                normalizeDatabaseId(propertyId),
            ],
            connection,
        ),
    );
}

function buildTarget(type, property, resource) {
    const conversion =
        type === CLEARANCE_TYPE.RESERVATION_CONVERSION;

    return normalizeClearanceTarget({
        type,

        propertyId: property.id,

        reservationId:
            conversion ? resource.id : null,

        saleId:
            conversion ? null : resource.id,

        resourceRowVersion:
            resource.row_version,
    });
}

export async function lockClearanceApprovalTarget(
    input,
    connection,
) {
    assertCommercialTransaction(connection);

    const type =
        normalizeClearanceType(input.type);

    const table = getResourceTable(type);

    const locator = requireRecord(
        await queryOne(
            `SELECT
                CAST(id AS CHAR) AS id,
                CAST(property_id AS CHAR) AS property_id
             FROM ${table}
             WHERE public_id = ?`,
            [normalizePublicId(input.resourceId)],
            connection,
        ),
    );

    const property = await lockProperty(
        locator.property_id,
        connection,
    );

    const resource = await lockResource(
        table,
        locator.id,
        property.id,
        connection,
    );

    if (
        normalizePublicId(resource.public_id) !==
            normalizePublicId(input.resourceId) ||
        normalizeDatabaseId(resource.row_version) !==
            normalizeDatabaseId(input.resourceRowVersion) ||
        property.archived_at !== null ||
        property.listing_type !== 'sale'
    ) {
        throw new AuthorizationError();
    }

    const expectedStatus =
        type === CLEARANCE_TYPE.RESERVATION_CONVERSION
            ? 'confirmed'
            : 'pending';

    if (resource.status !== expectedStatus) {
        throw new AuthorizationError();
    }

    return Object.freeze({
        property: Object.freeze(property),
        resource: Object.freeze(resource),
        target: buildTarget(type, property, resource),
    });
}

export async function lockClearanceRevocationTarget(
    evidencePublicId,
    connection,
) {
    assertCommercialTransaction(connection);

    const publicId =
        normalizePublicId(evidencePublicId);

    /*
     * Locate first without locking evidence.
     * The property and resource must be locked first.
     */
    const locator = requireRecord(
        await queryOne(
            `SELECT
                CAST(id AS CHAR) AS id,
                CAST(property_id AS CHAR) AS property_id,
                CAST(reservation_id AS CHAR)
                    AS reservation_id,
                CAST(sale_id AS CHAR) AS sale_id,
                clearance_type
             FROM commercial_clearance_evidence
             WHERE public_id = ?`,
            [publicId],
            connection,
        ),
    );

    const type =
        normalizeClearanceType(locator.clearance_type);

    const property = await lockProperty(
        locator.property_id,
        connection,
    );

    const table = getResourceTable(type);

    const resourceId =
        type === CLEARANCE_TYPE.RESERVATION_CONVERSION
            ? locator.reservation_id
            : locator.sale_id;

    const resource = await lockResource(
        table,
        resourceId,
        property.id,
        connection,
    );

    return Object.freeze({
        evidenceId:
            normalizeDatabaseId(locator.id),

        evidencePublicId: publicId,

        property: Object.freeze(property),

        resource: Object.freeze(resource),

        target:
            buildTarget(type, property, resource),
    });
}

export const CLEARANCE_TARGET_CAPABILITIES =
    Object.freeze({
        allowlistedResourceTables: true,
        propertyFirstLocking: true,
        resourceVersionValidation: true,
        resourceStatusValidation: true,
        existingEvidenceRevocationLocator: true,
        activationReady: false,
    });
