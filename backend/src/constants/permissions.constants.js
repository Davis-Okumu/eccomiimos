export const PERMISSION_ACTIONS = Object.freeze({
    READ: 'read',
    CREATE: 'create',
    UPDATE: 'update',
    DELETE: 'delete',
    ARCHIVE: 'archive',
    RESTORE: 'restore',
    APPROVE: 'approve',
    PUBLISH: 'publish',
    ASSIGN: 'assign',
    EXPORT: 'export',
    MANAGE: 'manage',
    RELEASE: 'release',
    SCHEDULE: 'schedule',
    CANCEL: 'cancel',
    ACTIVATE: 'activate',
    DEACTIVATE: 'deactivate',
});

export const PERMISSION_RESOURCES = Object.freeze([
    'auth',
    'administrators',
    'roles',
    'permissions',
    'dashboard',
    'properties',
    'property-types',
    'property-sales',
    'amenities',
    'locations',
    'construction',
    'services',
    'projects',
    'milestones',
    'tasks',
    'clients',
    'leads',
    'enquiries',
    'appointments',
    'quotations',
    'contracts',
    'invoices',
    'payments',
    'expenses',
    'contractors',
    'suppliers',
    'procurement',
    'documents',
    'media',
    'blog',
    'pages',
    'testimonials',
    'faqs',
    'notifications',
    'communications',
    'communication_suppressions',
    'communication_templates',
    'communication_messages',
    'newsletter',
    'campaigns',
    'reports',
    'audit',
    'outbox',
    'settings',
]);

export const PERMISSION_WILDCARD = '*';

const readOnly = Object.freeze(['read']);

const standard = Object.freeze([
    'read',
    'create',
    'update',
    'archive',
]);

export const PERMISSION_RESOURCE_ACTIONS = Object.freeze(
    Object.fromEntries(
        PERMISSION_RESOURCES.map((resource) => {
            let actions = standard;

            if (['dashboard', 'outbox'].includes(resource)) {
                actions = readOnly;
            }

            if (resource === 'audit') {
                actions = ['read', 'manage'];
            }

            if (resource === 'newsletter') {
                return [resource, Object.freeze(['read'])];
            }

            if (resource === 'campaigns') {
                return [
                    resource,
                    Object.freeze([
                        'read',
                        'create',
                        'update',
                        'schedule',
                        'cancel',
                        'recovery_read',
                        'recovery_pause',
                        'recovery_resume',

                    ]),
                ];
            }

            if (resource === 'communication_templates') {
                actions = [
                    'read',
                    'create',
                    'update',
                    'activate',
                    'deactivate',
                ];
            }

            if (resource === 'communication_messages') {
                actions = readOnly;
            }

            if (resource === 'communication_suppressions') {
                actions = ['read', 'create', 'release'];
            }

            if (resource === 'reports') {
                actions = ['read', 'export'];
            }

            if (resource === 'auth') {
                actions = ['read', 'manage'];
            }

            if ([
                'roles',
                'permissions',
                'administrators',
                'settings',
            ].includes(resource)) {
                actions = ['read', 'manage'];
            }

            if ([
                'properties',
                'projects',
                'services',
                'blog',
                'pages',
                'testimonials',
                'faqs',
            ].includes(resource)) {
                actions = [...standard, 'publish', 'restore'];
            }

            if ([
                'property-sales',
                'quotations',
                'contracts',
                'invoices',
                'payments',
                'expenses',
                'procurement',
            ].includes(resource)) {
                actions = [...standard, 'approve', 'export'];
            }

            if ([
                'leads',
                'enquiries',
                'appointments',
                'tasks',
                'milestones',
            ].includes(resource)) {
                actions = [...standard, 'assign'];
            }

            return [
                resource,
                Object.freeze([...actions]),
            ];
        }),
    ),
);

export const PERMISSION_CODES = Object.freeze(
    Object.entries(PERMISSION_RESOURCE_ACTIONS)
        .flatMap(([resource, actions]) =>
            actions.map(
                (action) => `${resource}.${action}`,
            ),
        ),
);

export const PERMISSIONS = Object.freeze(
    Object.fromEntries(
        PERMISSION_CODES.map((code) => [
            code.replace(/[.-]/g, '_').toUpperCase(),
            code,
        ]),
    ),
);
