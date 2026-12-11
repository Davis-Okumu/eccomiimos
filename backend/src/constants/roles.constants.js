export const ROLE_CODES = Object.freeze({
    SUPER_ADMIN: 'super_admin',
    ADMINISTRATOR: 'administrator',
    PROPERTY_AGENT: 'property_agent',
    SALES_MANAGER: 'sales_manager',
    PROJECT_MANAGER: 'project_manager',
    SITE_SUPERVISOR: 'site_supervisor',
    ACCOUNTANT: 'accountant',
    CONTENT_MANAGER: 'content_manager',
    CUSTOMER_SUPPORT: 'customer_support',
    CLIENT: 'client',
});

export const ADMIN_ROLE_CODES = Object.freeze(
    Object.values(ROLE_CODES).filter(
        (role) => role !== ROLE_CODES.CLIENT,
    ),
);

export const SYSTEM_ROLE_CODES = Object.freeze([
    ROLE_CODES.SUPER_ADMIN,
    ROLE_CODES.ADMINISTRATOR,
    ROLE_CODES.CLIENT,
]);

export const ROLE_STATUS = Object.freeze({
    ACTIVE: 'active',
    INACTIVE: 'inactive',
});
