import { randomUUID } from 'node:crypto';

import {
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
    normalizeMoney,
} from './commercial.policy.js';

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function'
    ) {
        throw new TypeError(
            'Transaction executor required.',
        );
    }
}

function assertMutation(result, operation) {
    if (result?.affectedRows !== 1) {
        throw new Error(
            `${operation} persistence failed.`,
        );
    }

    return result;
}

export function lockFinalizationReservation(
    reservationId,
    connection,
) {
    requireTransaction(connection);

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id,
            CAST(property_id AS CHAR) AS property_id,
            CAST(property_unit_id AS CHAR)
                AS property_unit_id,
            CAST(client_id AS CHAR) AS client_id,
            status,
            currency,
            CAST(row_version AS CHAR) AS row_version
         FROM property_reservations
         WHERE id = ?
         FOR UPDATE`,
        [normalizeDatabaseId(reservationId)],
        connection,
    );
}

export function lockFinalizationUnit(
    propertyId,
    unitId,
    connection,
) {
    requireTransaction(connection);

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id,
            CAST(property_id AS CHAR) AS property_id,
            status,
            currency,
            is_available,
            CAST(row_version AS CHAR) AS row_version
         FROM property_units
         WHERE id = ?
           AND property_id = ?
         FOR UPDATE`,
        [
            normalizeDatabaseId(unitId),
            normalizeDatabaseId(propertyId),
        ],
        connection,
    );
}

export function lockFinalizationRecord(
    saleId,
    requestId,
    connection,
) {
    requireTransaction(connection);

    return queryRows(
        `SELECT
            public_id,
            CAST(sale_id AS CHAR) AS sale_id,
            CAST(administrator_id AS CHAR)
                AS administrator_id,
            operation,
            reason_code,
            previous_status,
            final_status,
            CAST(sale_amount AS CHAR) AS sale_amount,
            CAST(settled_amount AS CHAR)
                AS settled_amount,
            currency,
            CAST(previous_row_version AS CHAR)
                AS previous_row_version,
            CAST(final_row_version AS CHAR)
                AS final_row_version,
            CAST(ownership_history_id AS CHAR)
                AS ownership_history_id
         FROM property_sale_finalizations
         WHERE sale_id = ?
            OR public_id = ?
         ORDER BY id
         LIMIT 2
         FOR UPDATE`,
        [
            normalizeDatabaseId(saleId),
            normalizePublicId(requestId),
        ],
        connection,
    );
}

export async function lockFinalizationConflicts(
    sale,
    connection,
) {
    requireTransaction(connection);

    const propertyId =
        normalizeDatabaseId(sale.property_id);

    const unitId =
        sale.property_unit_id == null
            ? null
            : normalizeDatabaseId(
                sale.property_unit_id,
            );

    const reservations = await queryRows(
        `SELECT id
         FROM property_reservations
         WHERE property_id = ?
           AND id <> ?
           AND status NOT IN (
                'cancelled',
                'expired',
                'released',
                'converted'
           )
           AND (
                ? IS NULL
                OR property_unit_id IS NULL
                OR property_unit_id = ?
           )
         LIMIT 1
         FOR UPDATE`,
        [
            propertyId,
            normalizeDatabaseId(sale.reservation_id),
            unitId,
            unitId,
        ],
        connection,
    );

    const sales = await queryRows(
        `SELECT id
         FROM property_sales
         WHERE property_id = ?
           AND id <> ?
           AND status NOT IN (
                'cancelled',
                'completed'
           )
           AND (
                ? IS NULL
                OR property_unit_id IS NULL
                OR property_unit_id = ?
           )
         LIMIT 1
         FOR UPDATE`,
        [
            propertyId,
            normalizeDatabaseId(sale.id),
            unitId,
            unitId,
        ],
        connection,
    );

    const leases = await queryRows(
        `SELECT id
         FROM property_leases
         WHERE property_id = ?
           AND status NOT IN (
                'cancelled',
                'expired',
                'terminated',
                'completed'
           )
           AND (
                ? IS NULL
                OR property_unit_id IS NULL
                OR property_unit_id = ?
           )
         LIMIT 1
         FOR UPDATE`,
        [
            propertyId,
            unitId,
            unitId,
        ],
        connection,
    );

    return Object.freeze({
        reservationConflict: reservations.length > 0,
        saleConflict: sales.length > 0,
        leaseConflict: leases.length > 0,
    });
}

export function lockCurrentOwnership(
    sale,
    connection,
) {
    requireTransaction(connection);

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            CAST(new_owner_id AS CHAR) AS new_owner_id,
            CAST(sale_id AS CHAR) AS sale_id,
            effective_at
         FROM property_ownership_history
         WHERE property_id = ?
           AND property_unit_id <=> ?
         ORDER BY effective_at DESC, id DESC
         LIMIT 1
         FOR UPDATE`,
        [
            normalizeDatabaseId(sale.property_id),

            sale.property_unit_id == null
                ? null
                : normalizeDatabaseId(
                    sale.property_unit_id,
                ),
        ],
        connection,
    );
}

export function findSaleOwnershipHistory(
    saleId,
    connection,
) {
    requireTransaction(connection);

    return queryRows(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id
         FROM property_ownership_history
         WHERE sale_id = ?
         LIMIT 2
         FOR UPDATE`,
        [normalizeDatabaseId(saleId)],
        connection,
    );
}

export async function insertSaleOwnershipHistory(
    sale,
    previousOwnerId,
    connection,
) {
    requireTransaction(connection);

    const publicId = randomUUID();

    const result = await executeMutation(
        `INSERT INTO property_ownership_history (
            public_id,
            property_id,
            property_unit_id,
            previous_owner_id,
            new_owner_id,
            sale_id,
            effective_at,
            notes
         ) VALUES (
            ?, ?, ?, ?, ?, ?,
            UTC_TIMESTAMP(6),
            ?
         )`,
        [
            publicId,
            normalizeDatabaseId(sale.property_id),

            sale.property_unit_id == null
                ? null
                : normalizeDatabaseId(
                    sale.property_unit_id,
                ),

            previousOwnerId == null
                ? null
                : normalizeDatabaseId(
                    previousOwnerId,
                ),

            normalizeDatabaseId(sale.client_id),
            normalizeDatabaseId(sale.id),

            'Ownership recorded through completed sale.',
        ],
        connection,
    );

    assertMutation(result, 'Ownership history');

    const record = await queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id
         FROM property_ownership_history
         WHERE public_id = ?
         FOR UPDATE`,
        [publicId],
        connection,
    );

    if (!record) {
        throw new Error(
            'Ownership history retrieval failed.',
        );
    }

    return record;
}

export async function persistFinalizedSale(
    sale,
    input,
    connection,
) {
    requireTransaction(connection);

    return assertMutation(
        await executeMutation(
            `UPDATE property_sales
             SET
                status = ?,

                completed_at = CASE
                    WHEN ? = 'completed'
                    THEN UTC_TIMESTAMP(6)
                    ELSE NULL
                END,

                cancelled_at = CASE
                    WHEN ? = 'cancelled'
                    THEN UTC_TIMESTAMP(6)
                    ELSE NULL
                END,

                row_version = row_version + 1

             WHERE id = ?
               AND row_version = ?
               AND status = 'pending'
               AND transaction_type = 'sale'
               AND completed_at IS NULL
               AND cancelled_at IS NULL`,
            [
                input.finalStatus,
                input.finalStatus,
                input.finalStatus,
                normalizeDatabaseId(sale.id),
                normalizeDatabaseId(
                    input.saleRowVersion,
                ),
            ],
            connection,
        ),
        'Sale finalization',
    );
}

export async function settleWholePropertyInventory(
    propertyId,
    operation,
    administratorId,
    connection,
) {
    requireTransaction(connection);

    if (!['complete', 'cancel'].includes(operation)) {
        throw new TypeError(
            'Invalid inventory settlement operation.',
        );
    }

    const status =
        operation === 'complete'
            ? 'sold'
            : 'available';

    const result = await executeMutation(
        `UPDATE properties
         SET
            status = ?,
            visibility = 'private',
            row_version = row_version + 1
         WHERE id = ?
           AND status = 'reserved'
           AND archived_at IS NULL`,
        [
            status,
            normalizeDatabaseId(propertyId),
        ],
        connection,
    );

    assertMutation(result, 'Property inventory');

    return assertMutation(
        await executeMutation(
            `INSERT INTO property_status_history (
                public_id,
                property_id,
                previous_status,
                new_status,
                changed_by_admin_id,
                reason
             ) VALUES (?, ?, 'reserved', ?, ?, ?)`,
            [
                randomUUID(),
                normalizeDatabaseId(propertyId),
                status,
                normalizeDatabaseId(administratorId),

                operation === 'complete'
                    ? 'Sale completed.'
                    : 'Sale cancelled.',
            ],
            connection,
        ),
        'Property status history',
    );
}

export async function settleUnitInventory(
    unit,
    operation,
    connection,
) {
    requireTransaction(connection);

    if (!['complete', 'cancel'].includes(operation)) {
        throw new TypeError(
            'Invalid unit settlement operation.',
        );
    }

    const completing = operation === 'complete';

    return assertMutation(
        await executeMutation(
            `UPDATE property_units
             SET
                status = ?,
                is_available = ?,
                row_version = row_version + 1
             WHERE id = ?
               AND property_id = ?
               AND row_version = ?
               AND status = 'reserved'
               AND is_available = 0`,
            [
                completing ? 'sold' : 'active',
                completing ? 0 : 1,
                normalizeDatabaseId(unit.id),
                normalizeDatabaseId(unit.property_id),
                normalizeDatabaseId(unit.row_version),
            ],
            connection,
        ),
        'Unit inventory settlement',
    );
}

export async function insertSaleFinalization(
    input,
    connection,
) {
    requireTransaction(connection);

    return assertMutation(
        await executeMutation(
            `INSERT INTO property_sale_finalizations (
                public_id,
                sale_id,
                administrator_id,
                operation,
                previous_status,
                final_status,
                reason_code,
                sale_amount,
                settled_amount,
                currency,
                previous_row_version,
                final_row_version,
                ownership_history_id
             ) VALUES (
                ?, ?, ?, ?, 'pending', ?, ?, ?,
                ?, ?, ?, ?, ?
             )`,
            [
                normalizePublicId(input.requestId),
                normalizeDatabaseId(input.saleId),
                normalizeDatabaseId(
                    input.administratorId,
                ),
                input.operation,
                input.finalStatus,
                input.reasonCode,
                normalizeMoney(input.saleAmount),
                normalizeMoney(input.settledAmount),
                input.currency,

                normalizeDatabaseId(
                    input.previousRowVersion,
                ),

                normalizeDatabaseId(
                    input.finalRowVersion,
                ),

                input.ownershipHistoryId == null
                    ? null
                    : normalizeDatabaseId(
                        input.ownershipHistoryId,
                    ),
            ],
            connection,
        ),
        'Sale finalization history',
    );
}
