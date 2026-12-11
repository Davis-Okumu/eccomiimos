const ACTORS = new Set([
    'client',
    'admin',
]);

const SCOPES = new Set([
    'own',
    'assigned',
    'all',
]);

const IDENTIFIER =
    /^[A-Za-z0-9_-]{1,128}$/;

const PERMISSION_VALUE =
    /^[A-Za-z0-9_.:-]{1,160}$/;

export function normalizeSessionPermissions(
    permissions,
) {
    if (!Array.isArray(permissions)) {
        throw new TypeError(
            'Invalid session permissions.',
        );
    }

    const records = [];
    const seen = new Set();

    for (const permission of permissions) {
        if (
            !permission ||
            typeof permission !== 'object' ||
            !PERMISSION_VALUE.test(
                permission.code ?? '',
            ) ||
            !PERMISSION_VALUE.test(
                permission.resource ?? '',
            ) ||
            !PERMISSION_VALUE.test(
                permission.action ?? '',
            ) ||
            !SCOPES.has(permission.accessScope)
        ) {
            throw new TypeError(
                'Invalid permission record.',
            );
        }

        for (const key of [
            'code',
            'resource',
            'action',
        ]) {
            if (typeof permission[key] !== 'string') {
                throw new TypeError(
                    'Invalid permission field.',
                );
            }
        }

        const record = Object.freeze({
            code: permission.code,
            resource: permission.resource,
            action: permission.action,
            accessScope: permission.accessScope,
        });

        const key = JSON.stringify(record);

        if (!seen.has(key)) {
            seen.add(key);
            records.push(record);
        }
    }

    return Object.freeze(records);
}

export function isVerifiedApplicationSession(
    session,
    actorType,
) {
    return Boolean(
        ACTORS.has(actorType) &&
        session?.status === 'authenticated' &&
        session.isAuthenticated === true &&
        session.actor?.actorType === actorType &&
        typeof session.actor.actorPublicId ===
            'string' &&
        IDENTIFIER.test(
            session.actor.actorPublicId,
        ) &&
        typeof session.sessionPublicId ===
            'string' &&
        IDENTIFIER.test(
            session.sessionPublicId,
        ) &&
        Array.isArray(session.requirements) &&
        session.requirements.length === 0 &&
        Array.isArray(session.permissions),
    );
}

export function hasSessionPermission(
    session,
    actorType,
    {
        resource,
        action,
        accessScope,
    } = {},
) {
    if (
        !isVerifiedApplicationSession(
            session,
            actorType,
        ) ||
        typeof resource !== 'string' ||
        typeof action !== 'string' ||
        !SCOPES.has(accessScope)
    ) {
        return false;
    }

    if (
        actorType === 'client' &&
        accessScope !== 'own'
    ) {
        return false;
    }

    /*
     * Exact matching mirrors the current backend.
     * Never infer broader access from a role name,
     * a permission label or a different scope.
     */

    return session.permissions.some(
        permission =>
            permission.resource === resource &&
            permission.action === action &&
            permission.accessScope === accessScope,
    );
}

export function resolveApplicationAccess({
    authenticationEnabled,
    previewEnabled,
    session,
    actorType,
}) {
    if (!ACTORS.has(actorType)) {
        return 'denied';
    }

    if (authenticationEnabled !== true) {
        return previewEnabled === true
            ? 'preview'
            : 'disabled';
    }

    /*
     * Preview mode has no authority when live
     * authentication is enabled.
     */

    if (session?.status === 'busy') {
        return 'loading';
    }

    if (
        isVerifiedApplicationSession(
            session,
            actorType,
        )
    ) {
        return 'verified';
    }

    return 'authentication_required';
}

export function shouldInvalidateSession({
    currentSession,
    requestSession,
    status,
    actorType,
}) {
    return (
        status === 401 &&
        currentSession === requestSession &&
        isVerifiedApplicationSession(
            currentSession,
            actorType,
        )
    );
}