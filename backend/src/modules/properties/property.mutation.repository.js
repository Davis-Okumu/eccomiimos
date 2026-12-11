import { randomUUID } from 'node:crypto';

import {
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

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

export function lockPropertyForMutation(publicId, executor) {
    requireExecutor(executor);

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id,
            property_type_id,
            location_id,
            status,
            visibility,
            asking_price,
            currency,
            archived_at,
            CAST(row_version AS CHAR) AS row_version
         FROM properties
         WHERE public_id = ?
         FOR UPDATE`,
        [publicId],
        executor,
    );
}

export async function replacePropertyDraft({
    propertyId,
    expectedVersion,
    administratorId,
    input,
    relations,
}, executor) {
    requireExecutor(executor);

    const values = {
        property_type_id: relations.propertyTypeId,
        location_id: relations.locationId,
        title: input.title,
        slug: input.slug,
        summary: input.summary,
        description: input.description,
        listing_type: input.listingType,
        currency: input.currency,
        asking_price: input.askingPrice,
        minimum_price: input.minimumPrice,
        price_on_request: Number(input.priceOnRequest),
        rental_period: input.rentalPeriod,
        bedrooms: input.bedrooms,
        bathrooms: input.bathrooms,
        parking_spaces: input.parkingSpaces,
        land_area: input.landArea,
        floor_area: input.floorArea,
        area_unit: input.areaUnit,
        year_built: input.yearBuilt,
        address_line: input.addressLine,
        latitude: input.latitude,
        longitude: input.longitude,
        show_exact_location: Number(input.showExactLocation),
        is_featured: Number(input.isFeatured),
        is_negotiable: Number(input.isNegotiable),
        seo_title: input.seoTitle,
        seo_description: input.seoDescription,
        updated_by_admin_id: administratorId,
    };

    const assignments = Object.keys(values)
        .map((column) => `${column} = ?`)
        .join(', ');

    const result = await executeMutation(
        `UPDATE properties
         SET ${assignments},
             row_version = row_version + 1
         WHERE id = ?
           AND row_version = ?
           AND status = 'draft'
           AND visibility = 'private'
           AND archived_at IS NULL`,
        [
            ...Object.values(values),
            propertyId,
            expectedVersion,
        ],
        executor,
    );

    assertOne(result);
}

export async function insertPropertyPriceHistory({
    propertyId,
    previousPrice,
    newPrice,
    currency,
    administratorId,
    reason,
}, executor) {
    requireExecutor(executor);

    const result = await executeMutation(
        `INSERT INTO property_price_history (
            public_id,
            property_id,
            property_unit_id,
            previous_price,
            new_price,
            currency,
            changed_by_admin_id,
            reason
         ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?)`,
        [
            randomUUID(),
            propertyId,
            previousPrice,
            newPrice,
            currency,
            administratorId,
            reason,
        ],
        executor,
    );

    assertOne(result);
}

export function lockActiveAmenity(publicId, executor) {
    requireExecutor(executor);

    return queryOne(
        `SELECT CAST(a.id AS CHAR) AS id,
                a.public_id
         FROM amenities a
         JOIN amenity_categories c
            ON c.id = a.category_id
         WHERE a.public_id = ?
           AND a.is_active = 1
           AND c.is_active = 1
         FOR UPDATE`,
        [publicId],
        executor,
    );
}

export function listPropertyAmenities(propertyId, executor) {
    return queryRows(
        `SELECT
            a.public_id AS amenity_id,
            a.name,
            a.slug,
            a.icon,
            pa.details,
            c.public_id AS category_id,
            c.name AS category_name,
            a.is_active,
            c.is_active AS category_is_active
         FROM property_amenities pa
         JOIN amenities a
            ON a.id = pa.amenity_id
         JOIN amenity_categories c
            ON c.id = a.category_id
         WHERE pa.property_id = ?
         ORDER BY c.sort_order, a.name, a.id`,
        [propertyId],
        executor,
    );
}

export async function replacePropertyAmenities({
    propertyId,
    expectedVersion,
    administratorId,
    amenities,
}, executor) {
    requireExecutor(executor);

    const existing = await queryRows(
        `SELECT CAST(amenity_id AS CHAR) AS amenity_id
         FROM property_amenities
         WHERE property_id = ?
         FOR UPDATE`,
        [propertyId],
        executor,
    );

    const desired = new Map(
        amenities.map((item) => [item.id, item]),
    );

    for (const row of existing) {
        if (!desired.has(row.amenity_id)) {
            assertOne(await executeMutation(
                `DELETE FROM property_amenities
                 WHERE property_id = ?
                   AND amenity_id = ?`,
                [propertyId, row.amenity_id],
                executor,
            ));
        }
    }

    const existingIds = new Set(
        existing.map((row) => row.amenity_id),
    );

    for (const amenity of amenities) {
        if (existingIds.has(amenity.id)) {
            await executeMutation(
                `UPDATE property_amenities
                 SET details = ?
                 WHERE property_id = ?
                   AND amenity_id = ?`,
                [amenity.details, propertyId, amenity.id],
                executor,
            );
        } else {
            assertOne(await executeMutation(
                `INSERT INTO property_amenities (
                    property_id,
                    amenity_id,
                    details
                 ) VALUES (?, ?, ?)`,
                [propertyId, amenity.id, amenity.details],
                executor,
            ));
        }
    }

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

export function listPropertyPriceHistory(propertyId, executor) {
    return queryRows(
        `SELECT public_id,
                previous_price,
                new_price,
                currency,
                reason,
                created_at
         FROM property_price_history
         WHERE property_id = ?
           AND property_unit_id IS NULL
         ORDER BY created_at DESC, id DESC
         LIMIT 100`,
        [propertyId],
        executor,
    );
}
