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
        throw new Error('Expected one affected row.');
    }
}

export function listFeatureDefinitions(executor) {
    return queryRows(
        `SELECT f.public_id, f.code, f.name,
                f.value_type, f.unit, f.options_json,
                f.is_filterable, f.is_required, f.is_active,
                t.public_id AS property_type_id,
                f.created_at, f.updated_at
         FROM property_features f
         LEFT JOIN property_types t
            ON t.id = f.property_type_id
         ORDER BY f.name, f.id`,
        [],
        executor,
    );
}

export async function insertFeatureDefinition(
    input,
    propertyTypeId,
    executor,
) {
    requireExecutor(executor);

    const publicId = randomUUID();

    assertOne(await executeMutation(
        `INSERT INTO property_features (
            public_id, property_type_id, code, name,
            value_type, unit, options_json,
            is_filterable, is_required, is_active
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
            publicId,
            propertyTypeId,
            input.code,
            input.name,
            input.valueType,
            input.unit,
            input.options.length > 0
                ? JSON.stringify(input.options)
                : null,
            Number(input.isFilterable),
            Number(input.isRequired),
        ],
        executor,
    ));

    return publicId;
}

export function lockApplicableFeatureDefinitions(
    propertyTypeId,
    executor,
) {
    requireExecutor(executor);

    return queryRows(
        `SELECT CAST(id AS CHAR) AS id,
                public_id, code, name, value_type,
                unit, options_json, is_required,
                is_filterable, is_active
         FROM property_features
         WHERE is_active = 1
           AND (
                property_type_id IS NULL
                OR property_type_id = ?
           )
         ORDER BY id
         FOR UPDATE`,
        [propertyTypeId],
        executor,
    );
}

export function listAssignedFeatures(propertyId, executor) {
    return queryRows(
        `SELECT f.public_id AS feature_id,
                f.code, f.name, f.value_type, f.unit,
                f.is_required, f.is_filterable, f.is_active,
                v.value_text,
                CAST(v.value_number AS CHAR) AS value_number,
                v.value_boolean, v.value_json
         FROM property_feature_values v
         JOIN property_features f ON f.id = v.feature_id
         WHERE v.property_id = ?
         ORDER BY f.name, f.id`,
        [propertyId],
        executor,
    );
}

export async function replaceAssignedFeatures({
    propertyId,
    expectedVersion,
    administratorId,
    assignments,
}, executor) {
    requireExecutor(executor);

    const existing = await queryRows(
        `SELECT CAST(feature_id AS CHAR) AS feature_id
         FROM property_feature_values
         WHERE property_id = ?
         ORDER BY feature_id
         FOR UPDATE`,
        [propertyId],
        executor,
    );

    const desired = new Set(
        assignments.map((item) => String(item.featureId)),
    );

    for (const row of existing) {
        if (!desired.has(String(row.feature_id))) {
            assertOne(await executeMutation(
                `DELETE FROM property_feature_values
                 WHERE property_id = ?
                   AND feature_id = ?`,
                [propertyId, row.feature_id],
                executor,
            ));
        }
    }

    const current = new Set(
        existing.map((row) => String(row.feature_id)),
    );

    for (const assignment of assignments) {
        const value = assignment.value;

        if (current.has(String(assignment.featureId))) {
            await executeMutation(
                `UPDATE property_feature_values
                 SET value_text = ?,
                     value_number = ?,
                     value_boolean = ?,
                     value_json = ?
                 WHERE property_id = ?
                   AND feature_id = ?`,
                [
                    value.text,
                    value.number,
                    value.boolean,
                    value.json,
                    propertyId,
                    assignment.featureId,
                ],
                executor,
            );
        } else {
            assertOne(await executeMutation(
                `INSERT INTO property_feature_values (
                    property_id, feature_id, value_text,
                    value_number, value_boolean, value_json
                 ) VALUES (?, ?, ?, ?, ?, ?)`,
                [
                    propertyId,
                    assignment.featureId,
                    value.text,
                    value.number,
                    value.boolean,
                    value.json,
                ],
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

export function listPublicAssignedFeatures(slug, executor) {
    return queryRows(
        `SELECT f.public_id AS feature_id,
                f.code, f.name, f.value_type, f.unit,
                v.value_text,
                CAST(v.value_number AS CHAR) AS value_number,
                v.value_boolean, v.value_json
         FROM properties p
         JOIN property_types t
            ON t.id = p.property_type_id
         JOIN locations l
            ON l.id = p.location_id
         JOIN counties c
            ON c.id = l.county_id
         JOIN countries country
            ON country.id = c.country_id
         JOIN property_feature_values v
            ON v.property_id = p.id
         JOIN property_features f
            ON f.id = v.feature_id
         WHERE p.slug = ?
           AND p.status = 'available'
           AND p.visibility = 'public'
           AND p.archived_at IS NULL
           AND p.published_at IS NOT NULL
           AND p.published_at <= UTC_TIMESTAMP(6)
           AND t.is_active = 1
           AND l.is_active = 1
           AND c.is_active = 1
           AND country.is_active = 1
           AND f.is_active = 1
           AND (
                f.property_type_id IS NULL
                OR f.property_type_id = p.property_type_id
           )
         ORDER BY f.name, f.id`,
        [slug],
        executor,
    );
}
