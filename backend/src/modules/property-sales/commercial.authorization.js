import {
    AuthenticationError,
    AuthorizationError,
} from '../../errors/index.js';

import {
    requireCsrf,
} from '../../middleware/csrf.middleware.js';

import {
    createPropertyAuthorizationBoundary,
} from '../properties/property.authorization.js';

import {
    assertRegisteredPropertyPermission,
} from '../properties/property.permissions.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
} from './commercial.policy.js';

import {
    COMMERCIAL_OPERATIONS,
    assertCommercialOperation,
    createCommercialPermissionRegistry,
} from './commercial.permissions.js';

import {
    normalizeProofIdentity,
} from './commercial.proof.policy.js';

function assertActorIdentity(actual, expected) {
    if (
        normalizeDatabaseId(actual) !==
        normalizeDatabaseId(expected)
    ) {
        throw new AuthorizationError();
    }
}

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function'
    ) {
        throw new TypeError(
            'Transaction executor required.',
        );
    }
}

export function createCommercialAuthorization({
    financialPermissions,
    assertSensitiveOperationProof,
} = {}) {
    if (
        typeof assertSensitiveOperationProof !== 'function'
    ) {
        throw new TypeError(
            'Trusted sensitive-operation proof verifier required.',
        );
    }

    const permissions =
        createCommercialPermissionRegistry({
            financialPermissions,
        });

    const boundary =
        createPropertyAuthorizationBoundary();

    const contexts = new WeakMap();

    function issueContext(request, actorType) {
        const underlying =
            actorType === 'admin'
                ? boundary.getAdministratorContext(request)
                : boundary.getClientContext(request);

        const context = Object.freeze(
            Object.create(null),
        );

        contexts.set(context, Object.freeze({
            underlying,
            actorType,
        }));

        return context;
    }

    function resolveContext(context, actorType) {
        if (
            !context ||
            typeof context !== 'object'
        ) {
            throw new AuthenticationError();
        }

        const record = contexts.get(context);

        if (
            !record ||
            record.actorType !== actorType
        ) {
            throw new AuthorizationError();
        }

        return record.underlying;
    }

    /*
     * Resolve identity through both private context boundaries.
     *
     * Neither an administrator ID nor a session ID supplied
     * independently by a caller constitutes authorization.
     */
    function resolveTrustedAdministratorAuthentication(
        context,
    ) {
        const underlying = resolveContext(
            context,
            'admin',
        );

        const authentication =
            boundary.resolveAdministratorAuthentication(
                underlying,
            );

        normalizeProofIdentity(authentication);

        return authentication;
    }

    function resolveTrustedAdministratorIdentity(
        context,
    ) {
        return normalizeProofIdentity(
            resolveTrustedAdministratorAuthentication(
                context,
            ),
        );
    }

    async function authorizeAdministrator(
        context,
        permission,
        { requiredScope = 'all' } = {},
    ) {
        if (requiredScope !== 'all') {
            throw new AuthorizationError();
        }

        assertRegisteredPropertyPermission(permission);

        const underlying =
            resolveContext(context, 'admin');

        const actor =
            await boundary.authorizeAdministrator(
                underlying,
                permission,
                { requiredScope: 'all' },
            );

        if (!actor?.auditContext) {
            throw new AuthorizationError();
        }

        return Object.freeze({
            administratorId: normalizeDatabaseId(
                actor.administratorId,
            ),

            auditContext: actor.auditContext,
        });
    }

    async function authorizeClient(context) {
        const underlying =
            resolveContext(context, 'client');

        const actor =
            await boundary.authorizeClient(
                underlying,
            );

        return Object.freeze({
            clientId: normalizeDatabaseId(
                actor.clientId,
            ),
        });
    }

    async function authorizeAdministratorOperation(
        context,
        operation,
    ) {
        assertCommercialOperation(operation);

        const required =
            permissions.getRequiredPermissions(
                operation,
            );

        let authorized = null;

        for (const permission of required) {
            const actor =
                await authorizeAdministrator(
                    context,
                    permission,
                    { requiredScope: 'all' },
                );

            if (authorized) {
                assertActorIdentity(
                    actor.administratorId,
                    authorized.administratorId,
                );
            }

            authorized = actor;
        }

        if (!authorized) {
            throw new AuthorizationError();
        }

        return authorized;
    }

    async function assertAuthorizedMutation({
        authorizationContext,
        administratorId,
        operation,
        resourceId,
        resourceVersion,
        proofToken,
        intent,
    }, connection) {
        requireTransaction(connection);

        const actor =
            await authorizeAdministratorOperation(
                authorizationContext,
                operation,
            );

        assertActorIdentity(
            actor.administratorId,
            administratorId,
        );

        const normalizedResourceId =
            normalizePublicId(resourceId);

        const normalizedVersion =
            normalizeDatabaseId(resourceVersion);

        if (
            permissions.isHighRiskOperation(
                operation,
            )
        ) {
            if (
                typeof proofToken !== 'string' ||
                !/^[A-Za-z0-9_-]{43}$/.test(proofToken) ||
                !intent ||
                typeof intent !== 'object' ||
                Array.isArray(intent) ||
                Object.keys(intent).length === 0
            ) {
                throw new AuthorizationError();
            }

            const approved =
                await assertSensitiveOperationProof(
                    Object.freeze({
                        authorizationContext,
                        administratorId:
                            actor.administratorId,
                        auditContext:
                            actor.auditContext,
                        operation,
                        resourceId:
                            normalizedResourceId,
                        resourceVersion:
                            normalizedVersion,
                        proofToken,
                        intent,
                    }),
                    connection,
                );

            if (approved !== true) {
                throw new AuthorizationError();
            }
        }

        return true;
    }

    async function assertFinalizationAuthorization({
        authorizationContext,
        administratorId,
        property,
        sale,
        operation,
        proofToken,
        intent,
    }, connection) {
        requireTransaction(connection);

        if (
            !property ||
            !sale ||
            !['complete', 'cancel'].includes(operation)
        ) {
            throw new AuthorizationError();
        }

        assertActorIdentity(
            property.id,
            sale.property_id,
        );

        return assertAuthorizedMutation({
            authorizationContext,
            administratorId,

            operation:
                operation === 'complete'
                    ? COMMERCIAL_OPERATIONS.SALE_COMPLETE
                    : COMMERCIAL_OPERATIONS.SALE_CANCEL,

            resourceId: sale.public_id,
            resourceVersion: sale.row_version,
            proofToken,
            intent,
        }, connection);
    }

    async function assertClientOwnership({
        authorizationContext,
        clientId,
    }) {
        const actor =
            await authorizeClient(
                authorizationContext,
            );

        assertActorIdentity(
            actor.clientId,
            clientId,
        );

        return true;
    }

    return Object.freeze({
        getAdministratorContext(request) {
            return issueContext(
                request,
                'admin',
            );
        },

        getClientContext(request) {
            return issueContext(
                request,
                'client',
            );
        },

        authorizeAdministrator,
        authorizeClient,

        authorizeAdministratorOperation,
        resolveTrustedAdministratorAuthentication,
        resolveTrustedAdministratorIdentity,
        assertAuthorizedMutation,
        assertFinalizationAuthorization,
        assertClientOwnership,

        createAdministratorSecurity() {
            return boundary.createAdministratorSecurity(
                requireCsrf,
            );
        },

        createClientSecurity() {
            return boundary.createClientSecurity(
                requireCsrf,
            );
        },
    });
}

export const COMMERCIAL_AUTHORIZATION_CAPABILITIES =
    Object.freeze({
        trustedRequestContexts: true,
        administratorAuthentication: true,
        clientAuthentication: true,
        inheritedAdministratorMfa: true,
        csrfProtection: true,
        canonicalPermissionValidation: true,
        independentFinancialAuthorization: true,
        resourceBoundSensitiveOperationProof: true,
        transactionBoundProofVerification: true,
        explicitProofTokenRequired: true,
        mutationIntentForwarding: true,
        clientOwnershipAssertion: true,
        finalizationAuthorizationAdapter: true,
        requestBodyAuthorizationContexts: false,
        implicitFinancialAuthorization: false,
        activationReady: false,
    });
