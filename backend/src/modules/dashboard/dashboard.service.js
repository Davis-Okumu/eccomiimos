import {
    assertAdmin,
    clientScope,
} from '../invoices/finance.shared.js';

import {
    getStatusCounts,
    getInvoiceSummary,
    getPaymentSummary,
    getUpcomingAppointments,
    getRecentEnquiries,
    getRecentProperties,
    getRecentQuotations,
    getRecentInvoices,
    getClientDocumentSummary,
    getRecentClientDocuments,
} from './dashboard.repository.js';

const administratorResources = Object.freeze({
    properties: 'properties',
    clients: 'clients',
    projects: 'projects',
    construction: 'construction',
    enquiries: 'enquiries',
    leads: 'leads',
    appointments: 'appointments',
    quotations: 'quotations',
    invoices: 'invoices',
    payments: 'payments',
    documents: 'documents',
    blog: 'blog',
    pages: 'pages',
});

function canRead(auth, resource, scope = 'all') {
    return Array.isArray(auth?.permissions) &&
        auth.permissions.some(permission =>
            permission.resource === resource &&
            permission.action === 'read' &&
            permission.accessScope === scope,
        );
}

async function resolveTasks(tasks) {
    const entries = await Promise.all(
        Object.entries(tasks).map(
            async ([key, task]) => [
                key,
                await task(),
            ],
        ),
    );

    return Object.fromEntries(entries);
}

export async function getAdministratorDashboard(auth) {
    assertAdmin(auth, 'dashboard', 'read');

    const counters = {};
    const recent = {};
    const finance = {};

    for (
        const [resource, permission]
        of Object.entries(administratorResources)
    ) {
        if (canRead(auth, permission)) {
            counters[resource] = () =>
                getStatusCounts(resource);
        }
    }

    if (canRead(auth, 'properties')) {
        recent.properties = getRecentProperties;
    }

    if (canRead(auth, 'enquiries')) {
        recent.enquiries = getRecentEnquiries;
    }

    if (canRead(auth, 'appointments')) {
        recent.appointments = getUpcomingAppointments;
    }

    if (canRead(auth, 'quotations')) {
        recent.quotations = getRecentQuotations;
    }

    if (canRead(auth, 'invoices')) {
        recent.invoices = getRecentInvoices;
        finance.invoices = getInvoiceSummary;
    }

    if (canRead(auth, 'payments')) {
        finance.payments = getPaymentSummary;
    }

    const result = await resolveTasks({
        counters: () => resolveTasks(counters),
        recent: () => resolveTasks(recent),
        finance: () => resolveTasks(finance),
    });

    return {
        ...result,
        generatedAt: new Date().toISOString(),
    };
}

export async function getClientDashboard(auth) {
    const clientId = clientScope(auth);

    const counters = {};
    const recent = {};
    const finance = {};

    const resources = [
        'projects',
        'construction',
        'enquiries',
        'appointments',
        'quotations',
        'invoices',
        'payments',
    ];

    for (const resource of resources) {
        if (canRead(auth, resource, 'own')) {
            counters[resource] = () =>
                getStatusCounts(resource, clientId);
        }
    }

    if (canRead(auth, 'enquiries', 'own')) {
        recent.enquiries = () =>
            getRecentEnquiries(clientId);
    }

    if (canRead(auth, 'appointments', 'own')) {
        recent.appointments = () =>
            getUpcomingAppointments(clientId);
    }

    if (canRead(auth, 'quotations', 'own')) {
        recent.quotations = () =>
            getRecentQuotations(clientId);
    }

    if (canRead(auth, 'invoices', 'own')) {
        recent.invoices = () =>
            getRecentInvoices(clientId);

        finance.invoices = () =>
            getInvoiceSummary(clientId);
    }

    if (canRead(auth, 'payments', 'own')) {
        finance.payments = () =>
            getPaymentSummary(clientId);
    }

    if (canRead(auth, 'documents', 'own')) {
        counters.documents = () =>
            getClientDocumentSummary(clientId);

        recent.documents = () =>
            getRecentClientDocuments(clientId);
    }

    const result = await resolveTasks({
        counters: () => resolveTasks(counters),
        recent: () => resolveTasks(recent),
        finance: () => resolveTasks(finance),
    });

    return {
        ...result,
        generatedAt: new Date().toISOString(),
    };
}
