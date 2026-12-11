const resources = Object.freeze({
    properties: {
        module: 'properties',
        title: 'Properties',
        base: '/properties',
        fields: [
            'title',
            'name',
            'description',
            'summary',
            'currency',
            'askingPrice',
            'status',
        ],
    },

    construction: {
        module: 'services',
        title: 'Construction services',
        base: '/construction',
        fields: [
            'name',
            'title',
            'description',
            'summary',
            'excerpt',
        ],
    },

    projects: {
        module: 'projects',
        title: 'Projects',
        base: '/projects',
        fields: [
            'name',
            'title',
            'description',
            'projectType',
            'progressPercent',
            'status',
        ],
    },

    blog: {
        module: 'blog',
        title: 'Blog',
        base: '/blog',
        fields: [
            'title',
            'excerpt',
            'body',
            'publishedAt',
            'published_at',
        ],
    },

    faqs: {
        module: 'faqs',
        title: 'Frequently asked questions',
        base: '/faqs',
        fields: ['question', 'answer'],
    },
});

export function getPublicDescriptor(key) {
    if (!Object.hasOwn(resources, key)) {
        throw new TypeError('Unsupported public resource.');
    }

    return resources[key];
}

export function publicReadPath(key, slug = null) {
    const descriptor = getPublicDescriptor(key);

    if (slug !== null) {
        if (
            key === 'faqs' ||
            typeof slug !== 'string' ||
            !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ||
            slug.length > 255
        ) {
            throw new TypeError('Invalid public record identifier.');
        }
    }

    return `/public/${descriptor.module}${
        slug ? `/${encodeURIComponent(slug)}` : ''
    }`;
}

function projectRecord(input, descriptor) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        throw new TypeError('Invalid public record.');
    }

    const output = {};

    for (const field of [
        ...descriptor.fields,
        'slug',
        'publicId',
    ]) {
        const value = input[field];

        if (
            typeof value === 'string' &&
            value.length <= 200000
        ) {
            output[field] = value;
        } else if (
            typeof value === 'number' &&
            Number.isFinite(value)
        ) {
            output[field] = value;
        }
    }

    return output;
}

export function normalizePublicResponse(
    envelope,
    key,
    slug = null,
) {
    const descriptor = getPublicDescriptor(key);

    if (envelope?.success !== true) {
        throw new TypeError('Invalid public response.');
    }

    if (slug !== null) {
        return {
            records: [
                projectRecord(envelope.data, descriptor),
            ],
            pagination: null,
        };
    }

    const data = envelope.data;

    const rows = Array.isArray(data)
        ? data
        : data?.items;

    if (!Array.isArray(rows) || rows.length > 100) {
        throw new TypeError('Invalid public collection.');
    }

    const pagination =
        envelope.metadata?.pagination ??
        data?.pagination ??
        null;

    let pageInfo = null;

    if (pagination !== null) {
        const page = Number(pagination.page);
        const limit = Number(pagination.limit);
        const total = Number(pagination.total);

        const totalPages = Number(
            pagination.totalPages ?? Math.ceil(total / limit),
        );

        if (
            !Number.isSafeInteger(page) || page < 1 ||
            !Number.isSafeInteger(limit) || limit < 1 || limit > 100 ||
            !Number.isSafeInteger(total) || total < 0 ||
            !Number.isSafeInteger(totalPages) ||
            totalPages !== Math.ceil(total / limit) ||
            rows.length > limit
        ) {
            throw new TypeError('Invalid public pagination.');
        }

        pageInfo = { page, limit, total, totalPages };
    }

    return {
        records: rows.map(row =>
            projectRecord(row, descriptor),
        ),
        pagination: pageInfo,
    };
}

export function createPublicReader({
    enabled,
    request,
}) {
    if (
        typeof enabled !== 'function' ||
        typeof request !== 'function'
    ) {
        throw new TypeError('Invalid public reader dependencies.');
    }

    return async function read({
        key,
        slug = null,
        page = 1,
        signal,
    }) {
        if (enabled() !== true) {
            throw new Error('Public integration unavailable.');
        }

        if (
            !Number.isSafeInteger(page) ||
            page < 1 ||
            page > 10000
        ) {
            throw new TypeError('Invalid public page.');
        }

        const path = publicReadPath(key, slug);

        if (signal?.aborted) {
            throw new Error('Request interrupted.');
        }

        const response = await request({
            path,
            params: slug === null
                ? { page, limit: 20 }
                : undefined,
            signal,
        });

        if (signal?.aborted) {
            throw new Error('Request interrupted.');
        }

        const result = normalizePublicResponse(
            response,
            key,
            slug,
        );

        if (
            result.pagination &&
            result.pagination.page !== page
        ) {
            throw new Error('Unexpected public page.');
        }

        return result;
    };
}