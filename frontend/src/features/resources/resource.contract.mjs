import {
    verifiedSession,
} from '../dashboard/dashboard.contract.mjs';

const forbiddenFields = new Set([
    'password',
    'passwordHash',
    'password_hash',
    'token',
    'secret',
    'csrfToken',
    'sessionId',
    'storagePath',
    'storageKey',
    'privateKey',
    'credentials',
]);

function object(value) {
    return value !== null &&
        typeof value === 'object' &&
        !Array.isArray(value);
}

function integer(value) {
    if (
        typeof value === 'string' &&
        /^(0|[1-9]\d*)$/.test(value)
    ) {
        value = Number(value);
    }

    if (
        !Number.isSafeInteger(value) ||
        value < 0
    ) {
        throw new TypeError('Invalid pagination value.');
    }

    return value;
}

export function validDescriptor(descriptor, actor) {
    return (
        object(descriptor) &&
        ['client', 'admin'].includes(actor) &&
        descriptor.actor === actor &&
        typeof descriptor.key === 'string' &&
        /^[a-z][a-z0-9-]*$/.test(descriptor.key) &&
        typeof descriptor.endpoint === 'string' &&
        new RegExp(
            `^/${actor}/(?:[a-z][a-z0-9-]*|construction/requests)$`,
        ).test(descriptor.endpoint) &&
        ['single', 'list'].includes(descriptor.kind) &&
        Array.isArray(descriptor.fields) &&
        descriptor.fields.length > 0 &&
        descriptor.fields.every(field =>
            typeof field === 'string' &&
            (
                /^[a-zA-Z][a-zA-Z0-9]*$/.test(field) ||
                (
                    actor === 'admin' &&
                    descriptor.endpoint === '/admin/testimonials' &&
                    descriptor.key === 'testimonials' &&
                    descriptor.permission === 'testimonials' &&
                    ['display_name', 'display_title'].includes(field)
                ) ||
                (
                    actor === 'admin' &&
                    descriptor.endpoint === '/admin/pages' &&
                    descriptor.key === 'pages' &&
                    descriptor.permission === 'pages' &&
                    field === 'page_type'
                )
            ) &&
            !forbiddenFields.has(field) &&
            !['constructor', 'prototype'].includes(field),
        )
    );
}

export function canAccessResource(
    descriptor,
    session,
    actor,
) {
    if (
        !validDescriptor(descriptor, actor) ||
        !verifiedSession(session, actor)
    ) {
        return false;
    }

    if (descriptor.personal === true) {
        const personalEndpoint =
            descriptor.endpoint === `/${actor}/notifications` ||
            (
                actor === 'client' &&
                descriptor.endpoint === '/client/clients' &&
                descriptor.kind === 'single'
            );

        return personalEndpoint;
    }

    const scope = actor === 'client'
        ? 'own'
        : 'all';

    return session.permissions.some(permission =>
        permission?.resource === descriptor.permission &&
        permission?.action === 'read' &&
        permission?.accessScope === scope,
    );
}

export function authorizedResources(
    catalogue,
    session,
    actor,
) {
    return catalogue.filter(descriptor =>
        canAccessResource(
            descriptor,
            session,
            actor,
        ),
    );
}

function normalizeRecord(value, descriptor) {
    if (!object(value)) {
        throw new TypeError('Invalid business record.');
    }

    const result = {};

    for (const field of descriptor.fields) {
        if (!Object.hasOwn(value, field)) {
            continue;
        }

        const entry = value[field];

        if (
            entry === null ||
            typeof entry === 'boolean' ||
            (
                typeof entry === 'string' &&
                entry.length <= 10000
            ) ||
            (
                typeof entry === 'number' &&
                Number.isFinite(entry)
            )
        ) {
            result[field] = entry;
        }
    }

    if (
        typeof value.publicId === 'string' &&
        value.publicId.length > 0 &&
        value.publicId.length <= 128
    ) {
        result.publicId = value.publicId;
    }

    return result;
}

export function normalizeResourceResponse(
    envelope,
    descriptor,
    requestedPage = 1,
) {
    if (envelope?.success !== true) {
        throw new TypeError('Invalid resource response.');
    }

    if (descriptor.kind === 'single') {
        return {
            records: [
                normalizeRecord(
                    envelope.data,
                    descriptor,
                ),
            ],
            pagination: null,
        };
    }

    const listData = envelope.data;

    const items = Array.isArray(listData)
        ? listData
        : listData?.items;

    if (
        !Array.isArray(items) ||
        items.length > 100
    ) {
        throw new TypeError('Invalid resource list.');
    }

    const rawPagination =
        envelope.metadata?.pagination ??
        listData?.pagination ??
        null;

    let pagination = null;

    if (rawPagination !== null) {
        if (!object(rawPagination)) {
            throw new TypeError('Invalid pagination.');
        }

        const page = integer(
            rawPagination.page,
        );

        const limit = integer(
            rawPagination.limit,
        );

        const total = integer(
            rawPagination.total,
        );

        const totalPages = integer(
            rawPagination.totalPages ??
            Math.ceil(total / limit),
        );

        if (
            page !== requestedPage ||
            limit < 1 ||
            limit > 100 ||
            items.length > limit ||
            totalPages !== Math.ceil(total / limit)
        ) {
            throw new TypeError(
                'Inconsistent resource pagination.',
            );
        }

        pagination = {
            page,
            limit,
            total,
            totalPages,
        };
    }

    return {
        records: items.map(item =>
            normalizeRecord(item, descriptor),
        ),

        pagination,
    };
}

export function resourceSessionKey(
    session,
    descriptor,
    actor,
) {
    if (
        !canAccessResource(
            descriptor,
            session,
            actor,
        )
    ) {
        return null;
    }

    return JSON.stringify([
        actor,
        session.actor.actorPublicId,
        session.sessionPublicId,
        descriptor.key,
        descriptor.permission,
    ]);
}

export function createResourceReader({
    actor,
    catalogue,
    enabled,
    request,
}) {
    if (
        !['client', 'admin'].includes(actor) ||
        !Array.isArray(catalogue) ||
        typeof enabled !== 'function' ||
        typeof request !== 'function'
    ) {
        throw new TypeError(
            'Invalid resource dependencies.',
        );
    }

    const routes = new Map();

    for (const descriptor of catalogue) {
        if (
            !validDescriptor(descriptor, actor) ||
            routes.has(descriptor.key)
        ) {
            throw new TypeError(
                'Invalid resource catalogue.',
            );
        }

        routes.set(
            descriptor.key,
            Object.freeze({
                ...descriptor,
                fields: Object.freeze([
                    ...descriptor.fields,
                ]),
            }),
        );
    }

    return async function readResource({
        key,
        session,
        page = 1,
        signal,
    }) {
        if (enabled() !== true) {
            throw new Error(
                'Resource integration disabled.',
            );
        }

        const descriptor = routes.get(key);

        if (
            !descriptor ||
            !canAccessResource(
                descriptor,
                session,
                actor,
            )
        ) {
            throw new Error('Resource access denied.');
        }

        if (
            !Number.isSafeInteger(page) ||
            page < 1 ||
            page > 10000
        ) {
            throw new TypeError('Invalid resource page.');
        }

        if (signal?.aborted) {
            throw new Error('Request cancelled.');
        }

        const envelope = await request({
            endpoint: descriptor.endpoint,
            params: descriptor.kind === 'list'
                ? {
                    page,
                    limit: 20,
                }
                : undefined,

            signal,
        });

        if (signal?.aborted) {
            throw new Error('Request cancelled.');
        }

        return normalizeResourceResponse(
            envelope,
            descriptor,
            page,
        );
    };
}