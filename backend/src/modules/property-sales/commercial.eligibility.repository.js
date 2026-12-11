import {
    queryOne,
} from '../../database/index.js';

import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
} from './commercial.policy.js';

import {
    assertCommercialTransaction,
} from './commercial.transaction.js';

const RESOURCE_TABLES = Object.freeze({
    reservation: 'property_reservations',
    sale: 'property_sales',
});

function resolveTable(resourceType) {
    if (!Object.hasOwn(RESOURCE_TABLES, resourceType)) {
        throw new AuthorizationError();
    }

    return RESOURCE_TABLES[resourceType];
}

/*
 * Locator queries intentionally do not acquire resource locks.
 *
 * The authoritative property row is locked first, followed by
 * the commercial resource. The relationship is then rechecked.
 */
export function findCommercialResourceLocator(
    resourceType,
    resourceId,
    connection,
) {
    assertCommercialTransaction(connection);

    const table = resolveTable(resourceType);

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id,
            CAST(property_id AS CHAR) AS property_id
         FROM ${table}
         WHERE public_id = ?
         LIMIT 1`,
        [
            normalizePublicId(resourceId),
        ],
        connection,
    );
}

export function lockCommercialEligibilityProperty(
    propertyId,
    connection,
) {
    assertCommercialTransaction(connection);

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id,
            status,
            listing_type,
            visibility,
            archived_at,
            currency,
            CAST(row_version AS CHAR) AS row_version
         FROM properties
         WHERE id = ?
         LIMIT 1
         FOR UPDATE`,
        [
            normalizeDatabaseId(propertyId),
        ],
        connection,
    );
}

export function lockCommercialEligibilityResource(
    resourceType,
    resourceId,
    connection,
) {
    assertCommercialTransaction(connection);

    const table = resolveTable(resourceType);

    const expiryProjection =
        resourceType === 'reservation'
            ? `CASE
                   WHEN expires_at IS NULL THEN 0
                   WHEN expires_at <= UTC_TIMESTAMP(6) THEN 1
                   ELSE 0
               END AS is_expired`
            : '0 AS is_expired';

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id,
            CAST(property_id AS CHAR) AS property_id,
            CAST(property_unit_id AS CHAR) AS property_unit_id,
            CAST(client_id AS CHAR) AS client_id,
            status,
            currency,
            CAST(row_version AS CHAR) AS row_version,
            ${expiryProjection}
         FROM ${table}
         WHERE public_id = ?
         LIMIT 1
         FOR UPDATE`,
        [
            normalizePublicId(resourceId),
        ],
        connection,
    );
}

export function lockCommercialEligibilityUnit(
    propertyId,
    unitId,
    connection,
) {
    assertCommercialTransaction(connection);

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            CAST(property_id AS CHAR) AS property_id,
            public_id,
            status,
            currency
         FROM property_units
         WHERE property_id = ?
           AND id = ?
         LIMIT 1
         FOR UPDATE`,
        [
            normalizeDatabaseId(propertyId),
            normalizeDatabaseId(unitId),
        ],
        connection,
    );
}

export const COMMERCIAL_ELIGIBILITY_REPOSITORY_CAPABILITIES =
    Object.freeze({
        allowlistedResourceTables: true,
        parameterizedResourceIdentifiers: true,
        propertyFirstLocking: true,
        resourceRelationshipRevalidation: true,
        exactDatabaseIdentifierProjection: true,
        exactVersionProjection: true,
        databaseClockExpiryEvaluation: true,
        coordinatorTransactionRequired: true,
        arbitraryTableNamesAccepted: false,
        resourceMutation: false,
        activationReady: false,
    });
