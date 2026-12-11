import {
    PERMISSION_RESOURCE_ACTIONS,
} from '../../src/constants/permissions.constants.js';

import {
    ensureSeedRow,
    label,
} from '../seed.helpers.js';

const ADMIN_ROLES = [
    'super_admin',
    'administrator',
    'property_agent',
    'sales_manager',
    'project_manager',
    'site_supervisor',
    'accountant',
    'content_manager',
    'customer_support',
];

const CLIENT_ACTIONS = {
    auth: ['read', 'manage'],
    dashboard: ['read'],
    properties: ['read'],
    'property-sales': ['read'],
    construction: ['read', 'create'],
    projects: ['read'],
    milestones: ['read'],
    clients: ['read', 'update'],
    enquiries: ['read', 'create'],
    appointments: ['read', 'create'],
    quotations: ['read'],
    contracts: ['read'],
    invoices: ['read'],
    payments: ['read'],
    documents: ['read'],
    notifications: ['read', 'update'],
};

export async function up(connection) {
    const roles = new Map();

    for (const code of ADMIN_ROLES) {
        const role = await ensureSeedRow(
            connection,
            'roles',
            { role_scope: 'admin', code },
            {
                name: label(code),
                is_system: 1,
            },
        );

        roles.set(code, role);
    }

    const clientRole = await ensureSeedRow(
        connection,
        'roles',
        {
            role_scope: 'client',
            code: 'client',
        },
        {
            name: 'Customer',
            is_system: 1,
        },
    );

    async function grant(role, permission, scope) {
        if (
            Number(role.is_active) !== 1 ||
            Number(permission.is_active) !== 1
        ) {
            throw new Error('Inactive access-control dependency.');
        }

        await ensureSeedRow(
            connection,
            'role_permissions',
            {
                role_id: role.id,
                permission_id: permission.id,
            },
            {
                assignment_scope: scope,
            },
            { publicId: false },
        );
    }

    for (
        const [resource, actions]
        of Object.entries(PERMISSION_RESOURCE_ACTIONS)
    ) {
        for (const action of actions) {
            const code = `${resource}.${action}`;

            const permission = await ensureSeedRow(
                connection,
                'permissions',
                {
                    permission_scope: 'admin',
                    code,
                },
                {
                    resource,
                    action,
                    access_scope: 'all',
                    name: `${label(resource)}: ${label(action)}`,
                    is_system: 1,
                },
            );

            await grant(
                roles.get('super_admin'),
                permission,
                'admin',
            );
        }
    }

    // Other administrator roles are created without
    // automatic broad privileges. Their assignments
    // will be configured through the RBAC module.

    for (
        const [resource, actions]
        of Object.entries(CLIENT_ACTIONS)
    ) {
        for (const action of actions) {
            const permission = await ensureSeedRow(
                connection,
                'permissions',
                {
                    permission_scope: 'client',
                    code: `${resource}.${action}`,
                },
                {
                    resource,
                    action,
                    access_scope: 'own',
                    name: `${label(resource)}: ${label(action)}`,
                    is_system: 1,
                },
            );

            await grant(
                clientRole,
                permission,
                'client',
            );
        }
    }
}
