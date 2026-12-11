import {
    queryRows,
    queryOne,
    executeMutation,
} from '../../database/index.js';

const propertyJoins = `
    JOIN property_types t
        ON t.id = p.property_type_id
    JOIN locations l
        ON l.id = p.location_id
    JOIN counties c
        ON c.id = l.county_id
    JOIN countries country
        ON country.id = c.country_id
`;

const publicConditions = `
    p.status = 'available'
    AND p.visibility = 'public'
    AND p.archived_at IS NULL
    AND p.published_at IS NOT NULL
    AND p.published_at <= UTC_TIMESTAMP(6)
    AND t.is_active = 1
    AND l.is_active = 1
    AND c.is_active = 1
    AND country.is_active = 1
`;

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

export function lockEngagementClient(clientId, executor) {
    requireExecutor(executor);

    return queryOne(
        `SELECT CAST(id AS CHAR) AS id
         FROM clients
         WHERE id = ?
         FOR UPDATE`,
        [clientId],
        executor,
    );
}

export function lockPublicFavouriteProperty(
    publicId,
    executor,
) {
    requireExecutor(executor);

    return queryOne(
        `SELECT CAST(p.id AS CHAR) AS id,
                p.public_id
         FROM properties p
         ${propertyJoins}
         WHERE p.public_id = ?
           AND ${publicConditions}
         FOR UPDATE`,
        [publicId],
        executor,
    );
}

export function findFavourite(
    clientId,
    propertyId,
    executor,
) {
    return queryOne(
        `SELECT created_at
         FROM property_favourites
         WHERE client_id = ?
           AND property_id = ?`,
        [clientId, propertyId],
        executor,
    );
}

export async function countClientFavourites(
    clientId,
    executor,
) {
    const row = await queryOne(
        `SELECT COUNT(*) AS total
         FROM property_favourites
         WHERE client_id = ?`,
        [clientId],
        executor,
    );

    return Number(row.total);
}

export async function insertFavourite(
    clientId,
    propertyId,
    executor,
) {
    requireExecutor(executor);

    const result = await executeMutation(
        `INSERT INTO property_favourites (
            client_id,
            property_id
         )
         VALUES (?, ?)`,
        [clientId, propertyId],
        executor,
    );

    if (result.affectedRows !== 1) {
        throw new Error(
            'Favourite insertion failed.',
        );
    }
}

export async function removeFavourite(
    clientId,
    publicId,
    executor,
) {
    requireExecutor(executor);

    const result = await executeMutation(
        `DELETE f
         FROM property_favourites f
         JOIN properties p
            ON p.id = f.property_id
         WHERE f.client_id = ?
           AND p.public_id = ?`,
        [clientId, publicId],
        executor,
    );

    if (![0, 1].includes(result.affectedRows)) {
        throw new Error(
            'Unexpected favourite deletion result.',
        );
    }

    return result.affectedRows === 1;
}

export async function listClientFavourites(
    clientId,
    pagination,
    executor,
) {
    const { page, limit } = pagination;
    const offset = (page - 1) * limit;

    const items = await queryRows(
        `SELECT
            p.public_id,
            p.title,
            p.slug,
            p.summary,
            p.listing_type,
            p.currency,
            CASE
                WHEN p.price_on_request = 0
                THEN CAST(p.asking_price AS CHAR)
                ELSE NULL
            END AS asking_price,
            p.price_on_request,
            p.bedrooms,
            p.bathrooms,
            p.available_from,
            t.public_id AS property_type_public_id,
            t.name AS property_type_name,
            l.public_id AS location_public_id,
            l.name AS location_name,
            c.name AS county_name,
            country.name AS country_name,
            f.created_at AS favourited_at
         FROM property_favourites f
         JOIN properties p
            ON p.id = f.property_id
         ${propertyJoins}
         WHERE f.client_id = ?
           AND ${publicConditions}
         ORDER BY f.created_at DESC, f.id DESC
         LIMIT ? OFFSET ?`,
        [clientId, limit, offset],
        executor,
    );

    const count = await queryOne(
        `SELECT COUNT(*) AS total
         FROM property_favourites f
         JOIN properties p
            ON p.id = f.property_id
         ${propertyJoins}
         WHERE f.client_id = ?
           AND ${publicConditions}`,
        [clientId],
        executor,
    );

    const total = Number(count.total);

    return {
        items,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
}

export async function getClientFavouriteStatus(
    clientId,
    publicId,
    executor,
) {
    const row = await queryOne(
        `SELECT f.created_at
         FROM property_favourites f
         JOIN properties p
            ON p.id = f.property_id
         ${propertyJoins}
         WHERE f.client_id = ?
           AND p.public_id = ?
           AND ${publicConditions}`,
        [clientId, publicId],
        executor,
    );

    return {
        isFavourite: row !== null,
        favouritedAt: row?.created_at ?? null,
    };
}

// Internal reporting foundation.
// Must be called through an authorized administrator service.
export async function countPropertyFavourites(
    propertyPublicId,
    executor,
) {
    const row = await queryOne(
        `SELECT COUNT(f.id) AS total
         FROM properties p
         LEFT JOIN property_favourites f
            ON f.property_id = p.id
         WHERE p.public_id = ?`,
        [propertyPublicId],
        executor,
    );

    return Number(row.total);
}
