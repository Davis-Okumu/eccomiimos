import {
    administratorStatuses,
    allPreviewPermissions,
    integrationDefinitions,
    settingsSections,
} from './administration.constants.js';

export function normalizeText(value) {
    return String(value ?? '').trim();
}

export function validateAdministrator(record, state) {
    if (
        !normalizeText(record.firstName) ||
        !normalizeText(record.lastName)
    ) {
        return 'First name and last name are required.';
    }

    if (
        record.firstName.length > 80 ||
        record.lastName.length > 80
    ) {
        return 'Administrator names are too long.';
    }

    if (
        record.email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.email)
    ) {
        return 'Enter a valid email address.';
    }

    if (
        state.administrators.some(item =>
            item.id !== record.id &&
            item.email.toLowerCase() === record.email.toLowerCase(),
        )
    ) {
        return 'This email address is already registered.';
    }

    if (!state.roles.some(item => item.id === record.roleId)) {
        return 'Select an existing role.';
    }

    if (!administratorStatuses.includes(record.status)) {
        return 'Invalid administrator status.';
    }

    const previous = state.administrators.find(
        item => item.id === record.id,
    );

    if (previous?.protected) {
        return 'The protected administrator cannot be modified.';
    }

    if (!previous && record.status !== 'invited') {
        return 'New preview administrators must start as invited.';
    }

    if (previous) {
        const transitions = {
            invited: ['invited', 'active', 'suspended'],
            active: ['active', 'suspended'],
            suspended: ['suspended', 'active'],
        };

        if (!transitions[previous.status]?.includes(record.status)) {
            return 'Invalid administrator status transition.';
        }
    }

    return '';
}

export function validateRole(record, state) {
    if (
        !normalizeText(record.name) ||
        record.name.length > 100
    ) {
        return 'Enter a role name of up to 100 characters.';
    }

    if (String(record.description || '').length > 1000) {
        return 'Role description is too long.';
    }

    if (
        state.roles.some(item =>
            item.id !== record.id &&
            item.name.toLowerCase() === record.name.toLowerCase(),
        )
    ) {
        return 'This role name already exists.';
    }

    if (
        !Array.isArray(record.permissions) ||
        record.permissions.some(
            item => !allPreviewPermissions.includes(item),
        )
    ) {
        return 'Invalid permission selection.';
    }

    if (
        state.roles.find(item => item.id === record.id)?.protected
    ) {
        return 'The protected administration role cannot be modified.';
    }

    return '';
}

export function validateSettings(settings) {
    for (const section of settingsSections) {
        for (const field of section.fields) {
            const value = settings[field.name];

            if (field.required && !normalizeText(value)) {
                return `${field.label} is required.`;
            }

            if (
                field.type === 'checkbox' &&
                typeof value !== 'boolean'
            ) {
                return `${field.label} is invalid.`;
            }

            if (
                field.options &&
                !field.options.includes(value)
            ) {
                return `${field.label} is invalid.`;
            }

            if (
                typeof value === 'string' &&
                value.length > 500
            ) {
                return `${field.label} is too long.`;
            }

            if (
                field.type === 'color' &&
                !/^#[a-f0-9]{6}$/i.test(value)
            ) {
                return `${field.label} is invalid.`;
            }
        }
    }

    if (
        settings.email &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.email)
    ) {
        return 'Enter a valid business email address.';
    }

    if (settings.website) {
        try {
            const url = new URL(settings.website);

            if (
                url.protocol !== 'https:' ||
                url.username ||
                url.password
            ) {
                return 'Use a valid HTTPS website address.';
            }
        } catch {
            return 'Invalid website address.';
        }
    }

    return '';
}

export function validateSecurity(policy) {
    if (
        !Number.isInteger(policy.sessionTimeout) ||
        policy.sessionTimeout < 5 ||
        policy.sessionTimeout > 120
    ) {
        return 'Session timeout must be between 5 and 120 minutes.';
    }

    if (
        !Number.isInteger(policy.maximumAttempts) ||
        policy.maximumAttempts < 3 ||
        policy.maximumAttempts > 10
    ) {
        return 'Maximum attempts must be between 3 and 10.';
    }

    for (const key of [
        'requireMfa',
        'securityAlerts',
        'requireReauthentication',
    ]) {
        if (typeof policy[key] !== 'boolean') {
            return 'Invalid security policy value.';
        }
    }

    return '';
}

export function validateIntegration(id, config) {
    const definition = integrationDefinitions.find(
        item => item.id === id,
    );

    if (!definition?.providers.includes(config.provider)) {
        return 'Invalid integration provider.';
    }

    if (typeof config.enabled !== 'boolean') {
        return 'Invalid integration configuration.';
    }

    if (
        config.enabled &&
        config.provider === 'Not configured'
    ) {
        return 'Select a provider before marking it as planned.';
    }

    return '';
}

export function formatAuditDate(value) {
    if (!value) return 'Preview initialization';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return 'Unavailable';
    }

    return new Intl.DateTimeFormat('en-KE', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Africa/Nairobi',
    }).format(date);
}