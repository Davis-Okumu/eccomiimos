import {
    appendAdvancedPublicConditions,
} from './property.search.policy.js';

import { randomUUID } from 'node:crypto';

import {
    queryRows,
    queryOne,
    executeMutation,
} from '../../database/index.js';

const joins = `
    FROM properties p
    JOIN property_types t ON t.id = p.property_type_id
    JOIN locations l ON l.id = p.location_id
    JOIN counties c ON c.id = l.county_id
    JOIN countries country ON country.id = c.country_id
`;

const publicFields = `
    p.public_id, p.reference, p.title, p.slug,
    p.summary, p.description, p.listing_type, p.status,
    p.currency,
    CASE WHEN p.price_on_request = 0
        THEN p.asking_price ELSE NULL END AS asking_price,
    p.price_on_request, p.rental_period,
    p.bedrooms, p.bathrooms, p.parking_spaces,
    p.land_area, p.floor_area, p.area_unit, p.year_built,
    p.is_featured, p.is_negotiable,
    p.published_at, p.available_from,
    p.seo_title, p.seo_description,
    CASE WHEN p.show_exact_location = 1
        THEN p.latitude ELSE NULL END AS latitude,
    CASE WHEN p.show_exact_location = 1
        THEN p.longitude ELSE NULL END AS longitude,
    CASE WHEN p.show_exact_location = 1
        THEN p.address_line ELSE NULL END AS address_line,
    t.public_id AS property_type_public_id,
    t.name AS property_type_name,
    l.public_id AS location_public_id,
    l.name AS location_name,
    c.name AS county_name,
    country.name AS country_name
`;

const adminFields = `
    ${publicFields},
    p.visibility,
    p.asking_price AS internal_asking_price,
    p.minimum_price,
    p.address_line AS internal_address_line,
    p.latitude AS internal_latitude,
    p.longitude AS internal_longitude,
    p.show_exact_location,
    p.archived_at,
    CAST(p.row_version AS CHAR) AS row_version,
    p.created_at,
    p.updated_at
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

const sortExpressions = Object.freeze({
    newest: 'p.published_at DESC, p.created_at DESC, p.id DESC',
    price_asc: 'p.asking_price IS NULL, p.asking_price ASC, p.id DESC',
    price_desc: 'p.asking_price IS NULL, p.asking_price DESC, p.id DESC',
    title: 'p.title ASC, p.id DESC',
});

function buildFilters(filters, publicOnly) {
    const clauses = [publicOnly ? publicConditions : '1 = 1'];
    const parameters = [];

    const add = (condition, value) => {
        clauses.push(condition);
        parameters.push(value);
    };

    if (filters.search) {
        const escaped = filters.search.replace(/[!%_]/g, '!$&');
        const pattern = `%${escaped}%`;

        clauses.push(`(
            p.title LIKE ? ESCAPE '!'
            OR p.reference LIKE ? ESCAPE '!'
            OR l.name LIKE ? ESCAPE '!'
        )`);

        parameters.push(pattern, pattern, pattern);
    }

    if (filters.propertyTypeId) {
        add('t.public_id = ?', filters.propertyTypeId);
    }

    if (filters.locationId) {
        add('l.public_id = ?', filters.locationId);
    }

    if (filters.listingType) {
        add('p.listing_type = ?', filters.listingType);
    }

    if (filters.currency) {
        add('p.currency = ?', filters.currency);
    }

    if (filters.minimumPrice !== undefined) {
        add('p.asking_price >= ?', filters.minimumPrice);
    }

    if (filters.maximumPrice !== undefined) {
        add('p.asking_price <= ?', filters.maximumPrice);
    }

    if (
        publicOnly &&
        (
            filters.minimumPrice !== undefined ||
            filters.maximumPrice !== undefined ||
            filters.sort === 'price_asc' ||
            filters.sort === 'price_desc'
        )
    ) {
        clauses.push('p.price_on_request = 0');
    }

    if (publicOnly) {
        appendAdvancedPublicConditions(
            filters,
            clauses,
            parameters,
        );
    }

    if (!publicOnly && filters.status) {
        add('p.status = ?', filters.status);
    }

    return {
        where: clauses.join(' AND '),
        parameters,
    };
}

async function listProperties(filters, publicOnly, executor) {
    const { where, parameters } = buildFilters(filters, publicOnly);

    const sort = Object.hasOwn(sortExpressions, filters.sort)
        ? sortExpressions[filters.sort]
        : sortExpressions.newest;

    const offset = (filters.page - 1) * filters.limit;

    const rows = await queryRows(
        `SELECT ${publicOnly ? publicFields : adminFields}
         ${joins}
         WHERE ${where}
         ORDER BY ${sort}
         LIMIT ? OFFSET ?`,
        [...parameters, filters.limit, offset],
        executor,
    );

    const count = await queryOne(
        `SELECT COUNT(*) AS total
         ${joins}
         WHERE ${where}`,
        parameters,
        executor,
    );

    return {
        items: rows,
        pagination: {
            page: filters.page,
            limit: filters.limit,
            total: Number(count.total),
            totalPages: Math.ceil(Number(count.total) / filters.limit),
        },
    };
}

export function listPublicProperties(filters, executor) {
    return listProperties(filters, true, executor);
}

export function listAdminProperties(filters, executor) {
    return listProperties(filters, false, executor);
}

export function findPublicPropertyBySlug(slug, executor) {
    return queryOne(
        `SELECT ${publicFields}
         ${joins}
         WHERE p.slug = ? AND ${publicConditions}`,
        [slug],
        executor,
    );
}

export function findAdminProperty(publicId, executor) {
    return queryOne(
        `SELECT ${adminFields}
         ${joins}
         WHERE p.public_id = ?`,
        [publicId],
        executor,
    );
}

export async function insertPropertyDraft(
    input,
    relations,
    administratorId,
    executor,
) {
    const publicId = randomUUID();
    const reference = `PROP-${randomUUID().toUpperCase()}`;

    const columns = {
        public_id: publicId,
        reference,
        property_type_id: relations.propertyTypeId,
        location_id: relations.locationId,
        title: input.title,
        slug: input.slug,
        summary: input.summary,
        description: input.description,
        listing_type: input.listingType,
        status: 'draft',
        visibility: 'private',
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
        created_by_admin_id: administratorId,
        updated_by_admin_id: administratorId,
    };

    const keys = Object.keys(columns);

    const result = await executeMutation(
        `INSERT INTO properties (${keys.join(', ')})
         VALUES (${keys.map(() => '?').join(', ')})`,
        Object.values(columns),
        executor,
    );

    if (result.affectedRows !== 1) {
        throw new Error('Property creation did not affect one row.');
    }

    const history = await executeMutation(
        `INSERT INTO property_status_history (
            public_id, property_id, previous_status,
            new_status, changed_by_admin_id, reason
         )
         SELECT ?, id, NULL, 'draft', ?, ?
         FROM properties
         WHERE public_id = ?`,
        [
            randomUUID(),
            administratorId,
            'Initial property creation',
            publicId,
        ],
        executor,
    );

    if (history.affectedRows !== 1) {
        throw new Error('Property history creation failed.');
    }

    return publicId;
}
