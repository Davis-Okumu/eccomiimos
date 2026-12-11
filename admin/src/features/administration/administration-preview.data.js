import {
    allPreviewPermissions,
    integrationDefinitions,
} from './administration.constants.js';

export const initialAdministrationState = {
    administrators: [
        {
            id: 'preview-admin-owner',
            firstName: 'System',
            lastName: 'Administrator',
            email: 'administrator@example.invalid',
            roleId: 'preview-role-owner',
            status: 'active',
            mfaEnabled: false,
            protected: true,
        },
        {
            id: 'preview-admin-property',
            firstName: 'Property',
            lastName: 'Manager',
            email: 'property@example.invalid',
            roleId: 'preview-role-property',
            status: 'active',
            mfaEnabled: false,
            protected: false,
        },
        {
            id: 'preview-admin-content',
            firstName: 'Content',
            lastName: 'Editor',
            email: 'content@example.invalid',
            roleId: 'preview-role-content',
            status: 'invited',
            mfaEnabled: false,
            protected: false,
        },
    ],

    roles: [
        {
            id: 'preview-role-owner',
            name: 'System administrator',
            description: 'Protected illustrative administration role.',
            permissions: [...allPreviewPermissions],
            protected: true,
        },
        {
            id: 'preview-role-property',
            name: 'Property manager',
            description: 'Property and customer relationship responsibilities.',
            permissions: allPreviewPermissions.filter(
                item =>
                    item.startsWith('properties.') ||
                    item.startsWith('customers.'),
            ),
            protected: false,
        },
        {
            id: 'preview-role-content',
            name: 'Content editor',
            description: 'Editorial and website content responsibilities.',
            permissions: allPreviewPermissions.filter(
                item =>
                    item.startsWith('content.') ||
                    item.startsWith('media.'),
            ),
            protected: false,
        },
    ],

    settings: {
        companyName: 'ECCOMIIMOS',
        email: '',
        phone: '',
        address: '',
        website: '',
        currency: 'KES',
        timezone: 'Africa/Nairobi',
        locale: 'en-KE',
        tagline: 'Building spaces. Creating possibilities.',
        primaryColor: '#172c26',
        accentColor: '#B89B72',
        enquiryNotifications: false,
        appointmentNotifications: false,
        paymentNotifications: false,
        securityNotifications: true,
    },

    security: {
        requireMfa: true,
        sessionTimeout: 30,
        maximumAttempts: 5,
        securityAlerts: true,
        requireReauthentication: true,
    },

    integrations: Object.fromEntries(
        integrationDefinitions.map(item => [
            item.id,
            {
                provider: 'Not configured',
                enabled: false,
            },
        ]),
    ),

    sessions: [
        {
            id: 'preview-session-1',
            administrator: 'System Administrator',
            device: 'Development browser',
            status: 'active',
            current: true,
        },
        {
            id: 'preview-session-2',
            administrator: 'Property Manager',
            device: 'Illustrative browser session',
            status: 'active',
            current: false,
        },
    ],

    audit: [
        {
            id: 'preview-audit-initial',
            action: 'preview.initialized',
            target: 'Administration workspace',
            actor: 'Preview system',
            description: 'Illustrative administration records initialized.',
            createdAt: null,
        },
    ],
};