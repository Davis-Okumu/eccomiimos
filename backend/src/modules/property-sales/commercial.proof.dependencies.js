import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    normalizeDatabaseId,
} from './commercial.policy.js';

import {
    createCommercialCredentialAdapter,
} from './commercial.credentials.js';

import {
    assertFreshCommercialPermissions,
} from './commercial.permission.service.js';

import {
    recordCommercialProofAudit,
} from './commercial.proof.audit.js';

import {
    createCommercialProofService,
} from './commercial.proof.service.js';

function requireFunction(value, name) {
    if (typeof value !== 'function') {
        throw new TypeError(
            `Missing commercial security dependency: ${name}.`,
        );
    }
}

export function createCommercialProofDependencies({
    resolveTrustedAdministratorIdentity,
    authorizeAdministratorOperation,
    assertTargetEligibility,
} = {}) {
    for (const [name, dependency] of Object.entries({
        resolveTrustedAdministratorIdentity,
        authorizeAdministratorOperation,
        assertTargetEligibility,
    })) {
        requireFunction(dependency, name);
    }

    const credentials =
        createCommercialCredentialAdapter({
            resolveTrustedAdministratorIdentity,
        });

    async function assertEligibleTarget(
        input,
        connection,
    ) {
        if (
            !input?.identity ||
            !input?.target ||
            !input?.authorizationContext
        ) {
            throw new AuthorizationError();
        }

        const administratorId =
            normalizeDatabaseId(
                input.identity.administratorId,
            );

        const permissionsVerified =
            await assertFreshCommercialPermissions({
                administratorId,

                operation:
                    input.target.operation,
            }, connection);

        if (permissionsVerified !== true) {
            throw new AuthorizationError();
        }

        const eligible =
            await assertTargetEligibility(
                input,
                connection,
            );

        if (eligible !== true) {
            throw new AuthorizationError();
        }

        return true;
    }

    return Object.freeze({
        resolveTrustedAdministratorIdentity,

        authorizeAdministratorOperation,

        verifyIssuanceCredentials:
            credentials.verifyIssuanceCredentials,

        assertCurrentSession:
            credentials.assertCurrentSession,

        assertTargetEligibility:
            assertEligibleTarget,

        recordProofAudit:
            recordCommercialProofAudit,
    });
}

export function createComposedCommercialProofService(
    dependencies,
) {
    return createCommercialProofService(
        createCommercialProofDependencies(
            dependencies,
        ),
    );
}

export const COMMERCIAL_PROOF_COMPOSITION_CAPABILITIES =
    Object.freeze({
        concreteCredentialAdapter: true,
        concretePermissionAdapter: true,
        concreteProofAuditAdapter: true,
        freshPermissionsBeforeTargetApproval: true,
        explicitTrustedIdentityDependency: true,
        explicitResourceEligibilityDependency: true,
        automaticTargetApproval: false,
        automaticPermissionApproval: false,
        automaticCredentialApproval: false,
        standaloneHttpRegistration: false,
        activationReady: false,
    });
