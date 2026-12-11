const resources = Object.freeze([
    'properties',
    'clients',
    'projects',
    'construction',
    'enquiries',
    'leads',
    'appointments',
    'quotations',
    'invoices',
    'payments',
    'documents',
    'blog',
    'pages',
]);

const clientResources = new Set([
    'projects',
    'construction',
    'enquiries',
    'appointments',
    'quotations',
    'invoices',
    'payments',
    'documents',
]);

const recentFields = Object.freeze({
    properties: ['reference', 'title', 'status'],
    enquiries: ['reference', 'subject', 'status', 'priority'],
    appointments: [
        'reference',
        'status',
        'startsAt',
        'timezone',
        'meetingMode',
    ],
    quotations: ['reference', 'title', 'status'],
    invoices: ['reference', 'status', 'dueDate'],
    documents: ['title', 'documentType'],
});

function record(value) {
    return value !== null &&
        typeof value === 'object' &&
        !Array.isArray(value);
}

function requireRecord(value) {
    if (!record(value)) {
        throw new TypeError('Invalid dashboard response.');
    }

    return value;
}

function count(value) {
    if (
        typeof value !== 'number' ||
        !Number.isSafeInteger(value) ||
        value < 0
    ) {
        throw new TypeError('Invalid dashboard count.');
    }

    return value;
}

function databaseCount(value) {
    if (
        typeof value === 'string' &&
        /^(0|[1-9]\d*)$/.test(value)
    ) {
        return count(Number(value));
    }

    return count(value);
}

export function exactDecimal(value) {
    if (
        typeof value !== 'string' ||
        !/^(0|[1-9]\d{0,39})(\.\d{1,8})?$/.test(value)
    ) {
        throw new TypeError('Invalid financial decimal.');
    }

    return value;
}

export function formatExactMoney(currency, value) {
    if (
        typeof currency !== 'string' ||
        !/^[A-Z]{3}$/.test(currency)
    ) {
        throw new TypeError('Invalid currency.');
    }

    const [whole, fraction] = exactDecimal(value).split('.');

    const grouped = whole.replace(
        /\B(?=(\d{3})+(?!\d))/g,
        ',',
    );

    return `${currency} ${grouped}${
        fraction === undefined ? '' : `.${fraction}`
    }`;
}

export function verifiedSession(session, actorType) {
    return (
        ['client', 'admin'].includes(actorType) &&
        session?.status === 'authenticated' &&
        session?.isAuthenticated === true &&
        session?.actor?.actorType === actorType &&
        typeof session.actor.actorPublicId === 'string' &&
        session.actor.actorPublicId.length > 0 &&
        typeof session.sessionPublicId === 'string' &&
        session.sessionPublicId.length > 0 &&
        Array.isArray(session.permissions)
    );
}

export function canRead(session, actorType, resource) {
    if (!verifiedSession(session, actorType)) {
        return false;
    }

    const scope = actorType === 'client' ? 'own' : 'all';

    if (
        actorType === 'client' &&
        !clientResources.has(resource)
    ) {
        return false;
    }

    return session.permissions.some(permission =>
        permission?.resource === resource &&
        permission?.action === 'read' &&
        permission?.accessScope === scope,
    );
}

export function dashboardAllowed(session, actorType) {
    if (!verifiedSession(session, actorType)) {
        return false;
    }

    return actorType === 'client' ||
        canRead(session, actorType, 'dashboard');
}

export function dashboardSessionKey(session, actorType) {
    if (!dashboardAllowed(session, actorType)) {
        return null;
    }

    const allowed = resources.filter(resource =>
        canRead(session, actorType, resource),
    );

    return JSON.stringify([
        actorType,
        session.actor.actorPublicId,
        session.sessionPublicId,
        allowed,
    ]);
}

function normalizeCounter(value) {
    requireRecord(value);

    const total = count(value.total);
    const byStatus = {};

    if (value.byStatus !== undefined) {
        const statuses = requireRecord(value.byStatus);

        for (const [status, quantity] of Object.entries(statuses)) {
            if (
                !/^[a-z][a-z0-9_]{0,63}$/.test(status) ||
                ['constructor', 'prototype', '__proto__'].includes(status)
            ) {
                throw new TypeError('Invalid dashboard status.');
            }

            byStatus[status] = count(quantity);
        }

        const sum = Object.values(byStatus).reduce(
            (result, amount) => result + amount,
            0,
        );

        if (!Number.isSafeInteger(sum) || sum !== total) {
            throw new TypeError('Inconsistent dashboard total.');
        }
    }

    return { total, byStatus };
}

function normalizeRecent(value, fields) {
    if (!Array.isArray(value) || value.length > 10) {
        throw new TypeError('Invalid recent records.');
    }

    return value.map(item => {
        requireRecord(item);

        if (
            typeof item.publicId !== 'string' ||
            item.publicId.length < 1 ||
            item.publicId.length > 128
        ) {
            throw new TypeError('Invalid recent record identifier.');
        }

        const result = { publicId: item.publicId };

        for (const field of fields) {
            const fieldValue = item[field];

            if (fieldValue === null || fieldValue === undefined) {
                continue;
            }

            if (
                typeof fieldValue !== 'string' ||
                fieldValue.length > 2000
            ) {
                throw new TypeError('Invalid recent record field.');
            }

            result[field] = fieldValue;
        }

        return result;
    });
}

function normalizeFinance(value, type) {
    if (!Array.isArray(value) || value.length > 200) {
        throw new TypeError('Invalid financial summary.');
    }

    const currencies = new Set();

    return value.map(item => {
        requireRecord(item);

        if (
            typeof item.currency !== 'string' ||
            !/^[A-Z]{3}$/.test(item.currency) ||
            currencies.has(item.currency)
        ) {
            throw new TypeError('Invalid financial currency.');
        }

        currencies.add(item.currency);

        if (type === 'invoices') {
            return {
                currency: item.currency,
                invoiceCount: databaseCount(item.invoiceCount),
                invoicedAmount: exactDecimal(item.invoicedAmount),
                paidAmount: exactDecimal(item.paidAmount),
                outstandingAmount: exactDecimal(item.outstandingAmount),
            };
        }

        return {
            currency: item.currency,
            paymentCount: databaseCount(item.paymentCount),
            recordedAmount: exactDecimal(item.recordedAmount),
        };
    });
}

export function normalizeDashboard(
    envelope,
    session,
    actorType,
) {
    if (!dashboardAllowed(session, actorType)) {
        throw new Error('Dashboard access denied.');
    }

    if (envelope?.success !== true) {
        throw new TypeError('Invalid dashboard envelope.');
    }

    const data = requireRecord(envelope.data);

    if (
        typeof data.generatedAt !== 'string' ||
        !Number.isFinite(Date.parse(data.generatedAt))
    ) {
        throw new TypeError('Invalid dashboard generation time.');
    }

    const rawCounters = requireRecord(data.counters);
    const rawRecent = requireRecord(data.recent);
    const rawFinance = requireRecord(data.finance);

    const counters = {};
    const recent = {};
    const finance = {};

    for (const resource of resources) {
        if (!canRead(session, actorType, resource)) {
            continue;
        }

        if (Object.hasOwn(rawCounters, resource)) {
            counters[resource] = normalizeCounter(
                rawCounters[resource],
            );
        }

        if (
            Object.hasOwn(recentFields, resource) &&
            Object.hasOwn(rawRecent, resource) &&
            !(actorType === 'admin' && resource === 'documents')
        ) {
            recent[resource] = normalizeRecent(
                rawRecent[resource],
                recentFields[resource],
            );
        }

        if (
            ['invoices', 'payments'].includes(resource) &&
            Object.hasOwn(rawFinance, resource)
        ) {
            finance[resource] = normalizeFinance(
                rawFinance[resource],
                resource,
            );
        }
    }

    return {
        counters,
        recent,
        finance,
        generatedAt: data.generatedAt,
    };
}

export function createDashboardReader({
    actorType,
    enabled,
    request,
}) {
    if (
        !['client', 'admin'].includes(actorType) ||
        typeof enabled !== 'function' ||
        typeof request !== 'function'
    ) {
        throw new TypeError('Invalid dashboard dependencies.');
    }

    return async function readDashboard(session, signal) {
        if (enabled() !== true) {
            throw new Error('Dashboard integration disabled.');
        }

        if (!dashboardAllowed(session, actorType)) {
            throw new Error('Dashboard access denied.');
        }

        if (signal?.aborted) {
            throw new Error('Dashboard request aborted.');
        }

        const response = await request(
            `/${actorType}/dashboard`,
            signal,
        );

        if (signal?.aborted) {
            throw new Error('Dashboard request aborted.');
        }

        return normalizeDashboard(
            response,
            session,
            actorType,
        );
    };
}