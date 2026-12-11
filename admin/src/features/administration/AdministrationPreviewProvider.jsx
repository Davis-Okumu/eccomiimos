import { useRef, useState } from 'react';

import { appConfig } from '../../config/app.config.js';

import { createPreviewId } from '../../utils/management.utils.js';

import { AdministrationPreviewContext } from
    './AdministrationPreviewContext.js';

import { initialAdministrationState } from
    './administration-preview.data.js';

import {
    validateAdministrator,
    validateRole,
    validateSettings,
    validateSecurity,
    validateIntegration,
    normalizeText,
} from './administration.utils.js';

export default function AdministrationPreviewProvider({ children }) {
    const enabled =
        appConfig.isDevelopment &&
        appConfig.previewEnabled;

    const [state, setState] = useState(() =>
        enabled
            ? structuredClone(initialAdministrationState)
            : null,
    );

    const current = useRef(state);

    function commit(next, action, target, description) {
        const event = {
            id: createPreviewId('audit'),
            action,
            target,
            description,
            actor: 'Development preview',
            createdAt: new Date().toISOString(),
        };

        const updated = {
            ...next,
            audit: [event, ...next.audit].slice(0, 500),
        };

        current.current = updated;
        setState(updated);
    }

    function saveAdministrator(input) {
        if (!enabled) return 'Preview is unavailable.';

        const previous = current.current;

        const existing = previous.administrators.find(
            item => item.id === input.id,
        );

        const record = {
            id: existing?.id || createPreviewId('administrator'),
            firstName: normalizeText(input.firstName),
            lastName: normalizeText(input.lastName),
            email: normalizeText(input.email).toLowerCase(),
            roleId: normalizeText(input.roleId),
            status: input.status,
            mfaEnabled: existing?.mfaEnabled || false,
            protected: existing?.protected || false,
        };

        const error = validateAdministrator(record, previous);

        if (error) return error;

        commit({
            ...previous,
            administrators: existing
                ? previous.administrators.map(item =>
                    item.id === record.id ? record : item,
                )
                : [...previous.administrators, record],
        },
        existing ? 'administrator.updated' : 'administrator.created',
        `${record.firstName} ${record.lastName}`,
        'Temporary administrator record saved.');

        return '';
    }

    function saveRole(input) {
        if (!enabled) return 'Preview is unavailable.';

        const previous = current.current;

        const existing = previous.roles.find(
            item => item.id === input.id,
        );

        const record = {
            id: existing?.id || createPreviewId('role'),
            name: normalizeText(input.name),
            description: normalizeText(input.description),
            permissions: Array.isArray(input.permissions)
                ? [...new Set(input.permissions)]
                : null,
            protected: existing?.protected || false,
        };

        const error = validateRole(record, previous);

        if (error) return error;

        commit({
            ...previous,
            roles: existing
                ? previous.roles.map(item =>
                    item.id === record.id ? record : item,
                )
                : [...previous.roles, record],
        },
        existing ? 'role.updated' : 'role.created',
        record.name,
        'Illustrative role configuration saved.');

        return '';
    }

    function removeRole(id) {
        if (!enabled) return 'Preview is unavailable.';

        const previous = current.current;
        const role = previous.roles.find(item => item.id === id);

        if (!role) return 'Role not found.';

        if (role.protected) {
            return 'Protected roles cannot be removed.';
        }

        if (
            previous.administrators.some(
                item => item.roleId === id,
            )
        ) {
            return 'Reassign administrators before removing this role.';
        }

        commit({
            ...previous,
            roles: previous.roles.filter(item => item.id !== id),
        },
        'role.removed',
        role.name,
        'Temporary role removed.');

        return '';
    }

    function saveSettings(settings) {
        if (!enabled) return 'Preview is unavailable.';

        const previous = current.current;

        const next = Object.fromEntries(
            Object.keys(previous.settings).map(key => [
                key,
                typeof settings[key] === 'string'
                    ? settings[key].trim()
                    : settings[key],
            ]),
        );

        const error = validateSettings(next);

        if (error) return error;

        commit(
            { ...previous, settings: next },
            'settings.updated',
            'Company configuration',
            'Temporary settings saved.',
        );

        return '';
    }

    function saveSecurity(policy) {
        if (!enabled) return 'Preview is unavailable.';

        const previous = current.current;

        const next = {
            requireMfa: policy.requireMfa,
            sessionTimeout: Number(policy.sessionTimeout),
            maximumAttempts: Number(policy.maximumAttempts),
            securityAlerts: policy.securityAlerts,
            requireReauthentication: policy.requireReauthentication,
        };

        const error = validateSecurity(next);

        if (error) return error;

        commit(
            { ...previous, security: next },
            'security.policy.updated',
            'Security policy',
            'Illustrative security policy saved without enforcement.',
        );

        return '';
    }

    function saveIntegration(id, input) {
        if (!enabled) return 'Preview is unavailable.';

        const previous = current.current;

        const config = {
            provider: input.provider,
            enabled: input.enabled,
        };

        const error = validateIntegration(id, config);

        if (error) return error;

        commit({
            ...previous,
            integrations: {
                ...previous.integrations,
                [id]: config,
            },
        },
        'integration.updated',
        id,
        'Integration preference saved. No connection attempted.');

        return '';
    }

    function revokeSession(id) {
        if (!enabled) return 'Preview is unavailable.';

        const previous = current.current;
        const session = previous.sessions.find(item => item.id === id);

        if (!session) return 'Session not found.';

        if (session.current) {
            return 'The current preview session is protected.';
        }

        if (session.status !== 'active') {
            return 'This preview session is already inactive.';
        }

        commit({
            ...previous,
            sessions: previous.sessions.map(item =>
                item.id === id
                    ? { ...item, status: 'revoked' }
                    : item,
            ),
        },
        'session.preview.revoked',
        session.administrator,
        'Illustrative session marked as revoked.');

        return '';
    }

    return (
        <AdministrationPreviewContext.Provider value={{
            enabled,
            state,
            saveAdministrator,
            saveRole,
            removeRole,
            saveSettings,
            saveSecurity,
            saveIntegration,
            revokeSession,
        }}>
            {children}
        </AdministrationPreviewContext.Provider>
    );
}