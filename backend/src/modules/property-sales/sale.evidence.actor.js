import {
    assertAuditContext,
} from '../audit/audit.context.js';

import {
    COMMERCIAL_OPERATIONS as OP,
} from './commercial.permissions.js';

import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    normalizeDatabaseId,
} from './commercial.policy.js';

import {
    assertCommercialTransaction,
} from './commercial.transaction.js';

/*
 * Each composition owns its private transaction actor map.
 *
 * A financial verifier may recover the trusted actor when
 * the originating internal callback omits actor fields.
 *
 * The map is not an authentication mechanism. Binding must
 * occur after fresh authorization by the shared security
 * boundary and before acquiring commercial resource locks.
 */
export function createClearanceActorBinding({
    assertFreshOperationAuthorization,
} = {}) {
    if (
        typeof assertFreshOperationAuthorization !==
            'function'
    ) {
        throw new TypeError(
            'Fresh commercial authorization required.',
        );
    }

    const actors = new WeakMap();

    const allowedOperations = new Set([
        OP.SALE_CREATE,
        OP.SALE_COMPLETE,
        OP.SALE_CANCEL,
    ]);

    async function bind({
        authorizationContext,
        administratorId,
        operation,
    }, connection) {
        assertCommercialTransaction(connection);

        if (
            !authorizationContext ||
            !allowedOperations.has(operation) ||
            actors.has(connection)
        ) {
            throw new AuthorizationError();
        }

        const actor =
            await assertFreshOperationAuthorization({
                authorizationContext,
                administratorId,
                operation,
            }, connection);

        const trustedId =
            normalizeDatabaseId(
                actor?.administratorId,
            );

        if (
            trustedId !==
                normalizeDatabaseId(administratorId) ||
            !actor.auditContext
        ) {
            throw new AuthorizationError();
        }

        const auditContext =
            assertAuditContext(actor.auditContext);

        if (
            auditContext.actorType !== 'admin' ||
            auditContext.source !== 'http' ||
            normalizeDatabaseId(
                auditContext.administratorId,
            ) !== trustedId
        ) {
            throw new AuthorizationError();
        }

        actors.set(
            connection,
            Object.freeze({
                authorizationContext,
                administratorId: trustedId,
                operation,
                auditContext,
            }),
        );

        return true;
    }

    function resolve(input, connection) {
        assertCommercialTransaction(connection);

        const actor = actors.get(connection);

        if (!actor) {
            throw new AuthorizationError();
        }

        if (
            input?.authorizationContext != null &&
            input.authorizationContext !==
                actor.authorizationContext
        ) {
            throw new AuthorizationError();
        }

        if (
            input?.administratorId != null &&
            normalizeDatabaseId(
                input.administratorId,
            ) !== actor.administratorId
        ) {
            throw new AuthorizationError();
        }

        if (
            input?.operation != null &&
            input.operation !== actor.operation
        ) {
            throw new AuthorizationError();
        }

        return actor.administratorId;
    }

    function clear(connection) {
        assertCommercialTransaction(connection);

        actors.delete(connection);
    }

    async function withBoundActor(
        input,
        connection,
        performOperation,
    ) {
        if (typeof performOperation !== 'function') {
            throw new TypeError(
                'Internal operation required.',
            );
        }

        await bind(input, connection);

        try {
            return await performOperation(connection);
        } finally {
            clear(connection);
        }
    }

    return Object.freeze({
        resolve,
        withBoundActor,
    });
}

export const CLEARANCE_ACTOR_CAPABILITIES =
    Object.freeze({
        privateTransactionActorStorage: true,
        freshOperationAuthorizationRequired: true,
        contextIdentityBinding: true,
        administratorIdentityBinding: true,
        originatingConnectionRequired: true,
        automaticScopedCleanup: true,
        rawAdministratorFallback: false,
        activationReady: false,
    });
