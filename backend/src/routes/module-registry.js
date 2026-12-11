const definitions = {
    auth: ['admin', 'client'],
    administrators: ['admin'],
    roles: ['admin'],
    permissions: ['admin'],
    dashboard: ['admin', 'client'],
    properties: ['admin', 'public', 'client'],
    'property-types': ['admin', 'public'],
    'property-sales': ['admin', 'client'],
    amenities: ['admin', 'public'],
    locations: ['admin', 'public'],
    construction: ['admin', 'public', 'client'],
    services: ['admin', 'public'],
    projects: ['admin', 'public', 'client'],
    milestones: ['admin', 'client'],
    tasks: ['admin'],
    clients: ['admin', 'client'],
    leads: ['admin'],
    enquiries: ['admin', 'public', 'client'],
    appointments: ['admin', 'public', 'client'],
    quotations: ['admin', 'client'],
    contracts: ['admin', 'client'],
    invoices: ['admin', 'client'],
    payments: ['admin', 'client', 'webhooks'],
    expenses: ['admin'],
    contractors: ['admin'],
    suppliers: ['admin'],
    procurement: ['admin'],
    documents: ['admin', 'client'],
    media: ['admin', 'public'],
    blog: ['admin', 'public'],
    pages: ['admin', 'public'],
    testimonials: ['admin', 'public', 'client'],
    faqs: ['admin', 'public'],
    notifications: ['admin', 'client'],
    communications: ['admin', 'client', 'webhooks'],
    newsletter: ['public'],
    reports: ['admin'],
    audit: ['admin', 'client'],
    outbox: ['admin'],
    settings: ['admin', 'public'],
};

export const MODULE_REGISTRY = Object.freeze(
    Object.fromEntries(
        Object.entries(definitions).map(
            ([name, interfaces]) => [
                name,
                Object.freeze([...interfaces]),
            ],
        ),
    ),
);

export function getInterfaceModules(apiInterface) {
    return Object.entries(MODULE_REGISTRY)
        .filter(([, interfaces]) =>
            interfaces.includes(apiInterface),
        )
        .map(([name]) => name);
}

export function validateModuleRegistration(
    moduleName,
    apiInterface,
) {
    if (
        !Object.hasOwn(MODULE_REGISTRY, moduleName) ||
        !MODULE_REGISTRY[moduleName].includes(apiInterface)
    ) {
        throw new TypeError('Invalid module interface registration.');
    }
}
