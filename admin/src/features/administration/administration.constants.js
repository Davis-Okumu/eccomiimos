export const administrationPaths = Object.freeze({
    '/administrators': 'administrators',
    '/roles': 'roles',
    '/permissions': 'permissions',
    '/security': 'security',
    '/audit-logs': 'audit',
    '/settings': 'settings',
    '/integrations': 'integrations',
    '/system': 'system',
});

export const administrationModules = {
    administrators: {
        title: 'Administrators',
        description: 'Manage administrative accounts, responsibilities and account status.',
    },
    roles: {
        title: 'Roles and responsibilities',
        description: 'Organize administrative responsibilities into reusable access profiles.',
    },
    permissions: {
        title: 'Permission management',
        description: 'Review and configure illustrative role permission assignments.',
    },
    security: {
        title: 'Security center',
        description: 'Review security policies, authentication readiness and session activity.',
    },
    audit: {
        title: 'Administrative audit logs',
        description: 'Review administrative actions and changes made within this preview.',
    },
    settings: {
        title: 'System settings',
        description: 'Maintain company information, regional preferences and communication settings.',
    },
    integrations: {
        title: 'External integrations',
        description: 'Review external service configuration and integration readiness.',
    },
    system: {
        title: 'System information',
        description: 'Review application capabilities and deployment readiness.',
    },
};

// These identifiers are illustrative frontend identifiers.
// They are not authoritative backend permission contracts.

export const permissionGroups = [
    {
        id: 'properties',
        title: 'Property management',
        actions: ['view', 'create', 'update', 'publish'],
    },
    {
        id: 'construction',
        title: 'Construction management',
        actions: ['view', 'create', 'update', 'manage'],
    },
    {
        id: 'customers',
        title: 'Customer relations',
        actions: ['view', 'create', 'update', 'manage'],
    },
    {
        id: 'finance',
        title: 'Finance and commercial operations',
        actions: ['view', 'create', 'update', 'approve'],
    },
    {
        id: 'content',
        title: 'Website content',
        actions: ['view', 'create', 'update', 'publish'],
    },
    {
        id: 'media',
        title: 'Media and documents',
        actions: ['view', 'upload', 'update', 'remove'],
    },
    {
        id: 'administration',
        title: 'Administration',
        actions: ['view', 'manage', 'assign'],
    },
    {
        id: 'settings',
        title: 'System configuration',
        actions: ['view', 'update'],
    },
    {
        id: 'audit',
        title: 'Audit and security',
        actions: ['view'],
    },
];

export const allPreviewPermissions = permissionGroups.flatMap(
    group => group.actions.map(action => `${group.id}.${action}`),
);

export const administratorStatuses = [
    'active',
    'invited',
    'suspended',
];

export const settingsSections = [
    {
        id: 'company',
        title: 'Company information',
        description: 'Public-facing company identity and contact information.',
        fields: [
            { name: 'companyName', label: 'Company name', required: true },
            { name: 'email', label: 'Business email', type: 'email' },
            { name: 'phone', label: 'Business telephone', type: 'tel' },
            { name: 'address', label: 'Business address', wide: true },
            { name: 'website', label: 'Website URL', type: 'url', wide: true },
        ],
    },
    {
        id: 'regional',
        title: 'Regional preferences',
        description: 'Display currency, timezone and localization preferences.',
        fields: [
            {
                name: 'currency',
                label: 'Display currency',
                options: ['KES', 'USD', 'EUR', 'GBP'],
            },
            {
                name: 'timezone',
                label: 'Timezone',
                options: ['Africa/Nairobi', 'UTC'],
            },
            {
                name: 'locale',
                label: 'Language and region',
                options: ['en-KE', 'en-GB', 'en-US'],
            },
        ],
    },
    {
        id: 'branding',
        title: 'Branding',
        description: 'Illustrative company brand preferences.',
        fields: [
            { name: 'tagline', label: 'Company tagline', wide: true },
            { name: 'primaryColor', label: 'Primary color', type: 'color' },
            { name: 'accentColor', label: 'Accent color', type: 'color' },
        ],
    },
    {
        id: 'notifications',
        title: 'Communication preferences',
        description: 'Preview configuration for future notification delivery.',
        fields: [
            {
                name: 'enquiryNotifications',
                label: 'New enquiry notifications',
                type: 'checkbox',
            },
            {
                name: 'appointmentNotifications',
                label: 'Appointment notifications',
                type: 'checkbox',
            },
            {
                name: 'paymentNotifications',
                label: 'Payment notifications',
                type: 'checkbox',
            },
            {
                name: 'securityNotifications',
                label: 'Security notifications',
                type: 'checkbox',
            },
        ],
    },
];

export const integrationDefinitions = [
    {
        id: 'email',
        title: 'Transactional email',
        description: 'Account notifications and business correspondence.',
        providers: ['Not configured', 'Resend', 'SMTP'],
    },
    {
        id: 'sms',
        title: 'SMS messaging',
        description: 'Appointment reminders and transactional notifications.',
        providers: ['Not configured', "Africa's Talking", 'Twilio'],
    },
    {
        id: 'payments',
        title: 'Payment services',
        description: 'Future payment provider integration.',
        providers: ['Not configured', 'M-Pesa', 'Other'],
    },
    {
        id: 'storage',
        title: 'File storage',
        description: 'Media assets and protected document storage.',
        providers: ['Not configured', 'Local storage', 'S3-compatible'],
    },
    {
        id: 'maps',
        title: 'Maps and locations',
        description: 'Property location and geographic display services.',
        providers: ['Not configured', 'Google Maps', 'OpenStreetMap'],
    },
    {
        id: 'analytics',
        title: 'Website analytics',
        description: 'Website measurement and reporting configuration.',
        providers: ['Not configured', 'Google Analytics', 'Plausible'],
    },
];