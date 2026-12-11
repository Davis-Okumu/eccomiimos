import {
    queryRows,
    queryOne,
} from '../../database/index.js';

export function listActivePropertyTypes(executor) {
    return queryRows(
        `SELECT t.public_id, t.name, t.slug,
                t.description, t.icon, t.sort_order,
                parent.public_id AS parent_public_id
         FROM property_types t
         LEFT JOIN property_types parent
            ON parent.id = t.parent_id
         WHERE t.is_active = 1
         ORDER BY t.sort_order, t.name, t.id`,
        [],
        executor,
    );
}

export function listActivePropertyLocations(executor) {
    return queryRows(
        `SELECT l.public_id, l.name, l.slug,
                l.location_type,
                c.public_id AS county_public_id,
                c.name AS county_name,
                country.name AS country_name
         FROM locations l
         JOIN counties c ON c.id = l.county_id
         JOIN countries country ON country.id = c.country_id
         WHERE l.is_active = 1
           AND c.is_active = 1
           AND country.is_active = 1
         ORDER BY country.name, c.name, l.name, l.id`,
        [],
        executor,
    );
}

export function listActiveAmenities(executor) {
    return queryRows(
        `SELECT a.public_id, a.name, a.slug,
                a.icon, a.description,
                c.public_id AS category_public_id,
                c.name AS category_name
         FROM amenities a
         JOIN amenity_categories c ON c.id = a.category_id
         WHERE a.is_active = 1 AND c.is_active = 1
         ORDER BY c.sort_order, a.name, a.id`,
        [],
        executor,
    );
}

export function listActivePropertyFeatures(typePublicId, executor) {
    return queryRows(
        `SELECT f.public_id, f.code, f.name,
                f.value_type, f.unit, f.options_json,
                f.is_filterable, f.is_required
         FROM property_features f
         LEFT JOIN property_types t
            ON t.id = f.property_type_id
         WHERE f.is_active = 1
           AND (
                f.property_type_id IS NULL
                OR (t.public_id = ? AND t.is_active = 1)
           )
         ORDER BY f.name, f.id`,
        [typePublicId],
        executor,
    );
}

export function lockActivePropertyType(publicId, executor) {
    return queryOne(
        `SELECT id, public_id
         FROM property_types
         WHERE public_id = ? AND is_active = 1
         FOR UPDATE`,
        [publicId],
        executor,
    );
}

export function lockActivePropertyLocation(publicId, executor) {
    return queryOne(
        `SELECT l.id, l.public_id
         FROM locations l
         JOIN counties c ON c.id = l.county_id
         JOIN countries country ON country.id = c.country_id
         WHERE l.public_id = ?
           AND l.is_active = 1
           AND c.is_active = 1
           AND country.is_active = 1
         FOR UPDATE`,
        [publicId],
        executor,
    );
}
