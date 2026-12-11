import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    createCommercialSecurity,
} from './commercial.security.js';

import {
    createComposedCommercialProofService,
} from './commercial.proof.dependencies.js';

import {
    assertCommercialTargetEligibility,
} from './commercial.eligibility.service.js';

import {
    assertCommercialTransaction,
    withCommercialTransaction,
} from './commercial.transaction.js';

import {
    assertFreshCommercialPermissions,
} from './commercial.permission.service.js';

import {
    normalizeProofIdentity,
} from './commercial.proof.policy.js';

import {
    normalizeDatabaseId,
} from './commercial.policy.js';

export const COMMERCIAL_ACTIVATION_ENABLED = false;

/*
 * Exactly one security boundary is created per composition.
 *
 * The deferred proof-service reference resolves the dependency
 * cycle without creating a second authorization boundary.
 */
export function createComposedCommercialSecurity() {
    let proofService = null;

    const security = createCommercialSecurity({
        async verifyAndConsumeSensitiveProof(
            input,
            connection,
        ) {
            assertCommercialTransaction(connection);

            if (!proofService) {
                throw new AuthorizationError();
            }

            const result =
                await proofService.verifyAndConsumeProof(
                    input,
                    connection,
                );

            if (result !== true) {
                throw new AuthorizationError();
            }

            return true;
        },
    });

    /*
     * Both existing proof and credential services expect the
     * original allowlisted authentication projection.
     *
     * Do not supply the reduced normalized identity here.
     * Each consumer performs its own normalization.
     */
    function resolveTrustedAdministratorIdentity(
        authorizationContext,
    ) {
        const authentication =
            security.resolveTrustedAdministratorAuthentication(
                authorizationContext,
            );

        normalizeProofIdentity(authentication);

        return authentication;
    }

    proofService = createComposedCommercialProofService({
        resolveTrustedAdministratorIdentity,

        authorizeAdministratorOperation:
            security.authorizeAdministratorOperation,

        assertTargetEligibility:
            assertCommercialTargetEligibility,
    });

    async function assertFreshOperationAuthorization({
        authorizationContext,
        administratorId,
        operation,
    }, connection) {
        assertCommercialTransaction(connection);

        const identity = normalizeProofIdentity(
            resolveTrustedAdministratorIdentity(
                authorizationContext,
            ),
        );

        if (
            identity.administratorId !==
            normalizeDatabaseId(administratorId)
        ) {
            throw new AuthorizationError();
        }

        const actor =
            await security.authorizeAdministratorOperation(
                authorizationContext,
                operation,
            );

        if (
            normalizeDatabaseId(actor.administratorId) !==
            identity.administratorId
        ) {
            throw new AuthorizationError();
        }

        const verified =
            await assertFreshCommercialPermissions({
                administratorId:
                    identity.administratorId,
                operation,
            }, connection);

        if (verified !== true) {
            throw new AuthorizationError();
        }

        return actor;
    }

    /*
     * Internal proof issuance entry point.
     *
     * No HTTP handler or route is registered by this module.
     */
    async function issueCommercialProof(input) {
        if (!COMMERCIAL_ACTIVATION_ENABLED) {
            throw new AuthorizationError();
        }

        return proofService.issueProof(input);
    }

    /*
     * Future mutation services must enter through this
     * coordinator before acquiring resource locks.
     */
    async function executeCommercialMutation(operation) {
        if (!COMMERCIAL_ACTIVATION_ENABLED) {
            throw new AuthorizationError();
        }

        if (typeof operation !== 'function') {
            throw new TypeError(
                'Internal commercial mutation required.',
            );
        }

        return withCommercialTransaction(operation);
    }

    return Object.freeze({
        getAdministratorContext:
            security.getAdministratorContext,

        getClientContext:
            security.getClientContext,

        authorizeClient:
            security.authorizeClient,

        authorizeAdministratorOperation:
            security.authorizeAdministratorOperation,

        createAdministratorSecurity:
            security.createAdministratorSecurity,

        createClientSecurity:
            security.createClientSecurity,

        createAdministratorAuthorizer:
            security.createAdministratorAuthorizer,

        assertClientOwnership:
            security.assertClientOwnership,

        authorizeResourceMutation:
            security.authorizeResourceMutation,

        assertDepositMutationAuthorization:
            security.assertDepositMutationAuthorization,

        assertReversalAuthorization:
            security.assertReversalAuthorization,

        assertFinalizationAuthorization:
            security.assertFinalizationAuthorization,

        assertFreshOperationAuthorization,
        issueCommercialProof,
        executeCommercialMutation,
    });
}

export const COMMERCIAL_COMPOSITION_CAPABILITIES =
    Object.freeze({
        sharedAuthorizationBoundary: true,
        trustedAuthenticationProjection: true,
        concreteCredentialVerification: true,
        freshPermissionVerification: true,
        preliminaryResourceEligibility: true,
        transactionalProofAudit: true,
        persistentProofVerification: true,
        deferredDependencyResolution: true,
        explicitActivationGuard: true,
        independentAuthorizationContexts: false,
        rawCredentialResolverExposed: false,
        rawProofServiceExposed: false,
        mutationServicesIntegrated: false,
        httpInterfacesRegistered: false,
        activationReady: false,
    });
