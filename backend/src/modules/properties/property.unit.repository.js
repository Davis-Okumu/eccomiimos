import { randomUUID } from 'node:crypto';

import {
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

const unitProjection = `
    public_id, unit_number, name, floor_number,
    bedrooms, bathrooms,
    CAST(floor_area AS CHAR) AS floor_area,
    CAST(price AS CHAR) AS price,
    currency, status, available_from,
    CAST(row_version AS CHAR) AS row_version,
    created_at, updated_at
`;

function requireExecutor(executor) {
    if (!executor || typeof executor.execute !== 'function') {
        throw new TypeError('Transaction executor required.');
    }
}

function assertOne(result) {
    if (result.affectedRows !== 1) {
        throw new Error('Expected exactly one affected row.');
    }
}

function unitValues(input) {
    return {
        unit_number: input.unitNumber,
        name: input.name,
        floor_number: input.floorNumber,
        bedrooms: input.bedrooms,
        bathrooms: input.bathrooms,
        floor_area: input.floorArea,
        price: input.price,
        currency: input.currency,
    };
}

export async function listPropertyUnits(
    propertyId,
    filters,
    executor,
) {
    const offset = (filters.page - 1) * filters.limit;

    const items = await queryRows(
        `SELECT ${unitProjection}
         FROM property_units
         WHERE property_id = ?
         ORDER BY unit_number, id
         LIMIT ? OFFSET ?`,
        [propertyId, filters.limit, offset],
        executor,
    );

    const count = await queryOne(
        `SELECT COUNT(*) AS total
         FROM property_units
         WHERE property_id = ?`,
        [propertyId],
        executor,
    );

    const total = Number(count.total);

    return {
        items,
        pagination: {
            page: filters.page,
            limit: filters.limit,
            total,
            totalPages: Math.ceil(total / filters.limit),
        },
    };
}

export function findPropertyUnit(
    propertyId,
    publicId,
    executor,
) {
    return queryOne(
        `SELECT ${unitProjection}
         FROM property_units
         WHERE property_id = ?
           AND public_id = ?`,
        [propertyId, publicId],
        executor,
    );
}

export function lockPropertyUnit(
    propertyId,
    publicId,
    executor,
) {
    requireExecutor(executor);

    return queryOne(
        `SELECT CAST(id AS CHAR) AS id,
                ${unitProjection}
         FROM property_units
         WHERE property_id = ?
           AND public_id = ?
         FOR UPDATE`,
        [propertyId, publicId],
        executor,
    );
}

export async function insertPropertyUnit(
    propertyId,
    input,
    executor,
) {
    requireExecutor(executor);

    const publicId = randomUUID();

    const values = {
        public_id: publicId,
        property_id: propertyId,
        ...unitValues(input),
        status: 'active',
    };

    const columns = Object.keys(values);

    assertOne(await executeMutation(
        `INSERT INTO property_units
            (${columns.join(', ')})
         VALUES (${columns.map(() => '?').join(', ')})`,
        Object.values(values),
        executor,
    ));

    return publicId;
}

export async function replacePropertyUnit({
    propertyId,
    unitId,
    expectedVersion,
    input,
}, executor) {
    requireExecutor(executor);

    const values = unitValues(input);

    const assignments = Object.keys(values)
        .map((column) => `${column} = ?`)
        .join(', ');

    assertOne(await executeMutation(
        `UPDATE property_units
         SET ${assignments},
             row_version = row_version + 1
         WHERE id = ?
           AND property_id = ?
           AND row_version = ?
           AND status = 'active'`,
        [
            ...Object.values(values),
            unitId,
            propertyId,
            expectedVersion,
        ],
        executor,
    ));
}

export async function incrementPropertyUnitVersion({
    propertyId,
    expectedVersion,
    administratorId,
}, executor) {
    requireExecutor(executor);

    assertOne(await executeMutation(
        `UPDATE properties
         SET row_version = row_version + 1,
             updated_by_admin_id = ?
         WHERE id = ?
           AND row_version = ?
           AND status = 'draft'
           AND visibility = 'private'
           AND archived_at IS NULL`,
        [
            administratorId,
            propertyId,
            expectedVersion,
        ],
        executor,
    ));
}

export async function insertUnitPriceHistory({
    propertyId,
    unitId,
    previousPrice,
    newPrice,
    currency,
    administratorId,
    reason,
}, executor) {
    requireExecutor(executor);

    assertOne(await executeMutation(
        `INSERT INTO property_price_history (
            public_id,
            property_id,
            property_unit_id,
            previous_price,
            new_price,
            currency,
            changed_by_admin_id,
            reason
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            randomUUID(),
            propertyId,
            unitId,
            previousPrice,
            newPrice,
            currency,
            administratorId,
            reason,
        ],
        executor,
    ));
}

export function listUnitPriceHistory(
    propertyId,
    unitId,
    executor,
) {
    return queryRows(
        `SELECT public_id,
                CAST(previous_price AS CHAR) AS previous_price,
                CAST(new_price AS CHAR) AS new_price,
                currency, reason, created_at
         FROM property_price_history
         WHERE property_id = ?
           AND property_unit_id = ?
         ORDER BY created_at DESC, id DESC
         LIMIT 100`,
        [propertyId, unitId],
        executor,
    );
}

export async function hasUnitCommercialReferences(
    propertyId,
    unitId,
    executor,
) {
    requireExecutor(executor);

    const result = await queryOne(
        `SELECT (
            EXISTS(
                SELECT 1 FROM property_offers
                WHERE property_id = ?
                  AND property_unit_id = ?
            )
            OR EXISTS(
                SELECT 1 FROM property_reservations
                WHERE property_id = ?
                  AND property_unit_id = ?
            )
            OR EXISTS(
                SELECT 1 FROM property_sales
                WHERE property_id = ?
                  AND property_unit_id = ?
            )
            OR EXISTS(
                SELECT 1 FROM property_leases
                WHERE property_id = ?
                  AND property_unit_id = ?
            )
         ) AS has_references`,
        [
            propertyId, unitId,
            propertyId, unitId,
            propertyId, unitId,
            propertyId, unitId,
        ],
        executor,
    );

    return Number(result.has_references) === 1;
}
