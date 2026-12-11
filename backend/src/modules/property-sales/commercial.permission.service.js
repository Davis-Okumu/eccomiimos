import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    listEffectivePermissions,
} from '../permissions/permissions.repository.js';

import {
    normalizeDatabaseId,
} from './commercial.policy.js';

import {
    createCommercialPermissionRegistry,
} from './commercial.permissions.js';

import {
    COMMERCIAL_FINANCIAL_PERMISSIONS,
} from './commercial.security.js';

const registry = createCommercialPermissionRegistry({
    financialPermissions:
        COMMERCIAL_FINANCIAL_PERMISSIONS,
});

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'Originating transaction required.',
        );
    }
}

export async function assertFreshCommercialPermissions({
    administratorId,
    operation,
}, connection) {
    requireTransaction(connection);

    const accountId =
        normalizeDatabaseId(administratorId);

    const requiredPermissions =
        registry.getRequiredPermissions(operation);

    const effectivePermissions =
        await listEffectivePermissions(
            'admin',
            accountId,
            connection,
        );

    if (!Array.isArray(effectivePermissions)) {
        throw new AuthorizationError();
    }

    for (const required of requiredPermissions) {
        const [resource, action] = required.split('.');

        const authorized =
            effectivePermissions.some(permission =>
                permission.code === required &&
                permission.resource === resource &&
                permission.action === action &&
                permission.accessScope === 'all',
            );

        if (!authorized) {
            throw new AuthorizationError();
        }
    }

    return true;
}

export function getCommercialOperationPermissions(
    operation,
) {
    return Object.freeze([
        ...registry.getRequiredPermissions(operation),
    ]);
}

export const COMMERCIAL_PERMISSION_SERVICE_CAPABILITIES =
    Object.freeze({
        canonicalPermissionRegistry: true,
        freshEffectivePermissionQuery: true,
        originatingTransactionRequired: true,
        exactPermissionCodeMatching: true,
        exactResourceMatching: true,
        exactActionMatching: true,
        unrestrictedScopeRequired: true,
        independentFinancialPermissions: true,
        cachedPermissionFallback: false,
        wildcardPermissionFallback: false,
        permissionMutationSerializationVerified: false,
        activationReady: false,
    });
