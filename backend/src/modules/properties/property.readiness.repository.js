import {
    queryRows,
    queryOne,
} from '../../database/index.js';

function requireExecutor(executor) {
    if (
        !executor ||
        typeof executor.execute !== 'function'
    ) {
        throw new TypeError(
            'Transaction executor required.',
        );
    }
}

export function lockPublicationUnits(
    propertyId,
    executor,
) {
    requireExecutor(executor);

    return queryRows(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id,
            unit_number,
            currency,
            CAST(price AS CHAR) AS price,
            status,
            available_from,
            CAST(row_version AS CHAR) AS row_version
         FROM property_units
         WHERE property_id = ?
         ORDER BY id
         LIMIT 10001
         FOR UPDATE`,
        [propertyId],
        executor,
    );
}

export async function hasPropertyCommercialHistory(
    propertyId,
    executor,
) {
    requireExecutor(executor);

    const result = await queryOne(
        `SELECT (
            EXISTS(
                SELECT 1
                FROM property_offers
                WHERE property_id = ?
            )
            OR EXISTS(
                SELECT 1
                FROM property_reservations
                WHERE property_id = ?
            )
            OR EXISTS(
                SELECT 1
                FROM property_sales
                WHERE property_id = ?
            )
            OR EXISTS(
                SELECT 1
                FROM property_leases
                WHERE property_id = ?
            )
        ) AS has_history`,
        [
            propertyId,
            propertyId,
            propertyId,
            propertyId,
        ],
        executor,
    );

    if (
        !result ||
        ![0, 1, '0', '1'].includes(result.has_history)
    ) {
        throw new Error(
            'Commercial history verification failed.',
        );
    }

    return Number(result.has_history) === 1;
}
