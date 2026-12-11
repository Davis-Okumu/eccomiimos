import {
    assertPlainRecord,
    assertCommunicationPublicId,
} from '../communications.policy.js';

export const SUPPRESSION_MANAGEMENT_PERMISSION =
    Object.freeze({
        VIEW: Object.freeze({
            resource: 'communication_suppressions',
            action: 'read',
            scope: 'all',
        }),

        ASSERT: Object.freeze({
            resource: 'communication_suppressions',
            action: 'create',
            scope: 'all',
        }),

        RELEASE: Object.freeze({
            resource: 'communication_suppressions',
            action: 'release',
            scope: 'all',
        }),
    });

export const SUPPRESSION_MANAGEMENT_OPERATION =
    Object.freeze({
        INSPECT: 'inspect',
        ASSERT: 'assert',
        RELEASE: 'release',
    });

const OPERATION_POLICY = Object.freeze({
    inspect: Object.freeze({
        permission: SUPPRESSION_MANAGEMENT_PERMISSION.VIEW,
        freshCredentialsRequired: false,
        transactionRequired: true,
        auditRequired: true,
    }),

    assert: Object.freeze({
        permission: SUPPRESSION_MANAGEMENT_PERMISSION.ASSERT,
        freshCredentialsRequired: true,
        transactionRequired: true,
        auditRequired: true,
    }),

    release: Object.freeze({
        permission: SUPPRESSION_MANAGEMENT_PERMISSION.RELEASE,
        freshCredentialsRequired: true,
        transactionRequired: true,
        auditRequired: true,
    }),
});

export function resolveSuppressionManagementPolicy(operation) {
    if (
        typeof operation !== 'string' ||
        !Object.hasOwn(OPERATION_POLICY, operation)
    ) {
        throw new TypeError(
            'Unsupported suppression management operation.',
        );
    }

    return OPERATION_POLICY[operation];
}

export function normalizeSuppressionManagementIdentity(input) {
    assertPlainRecord(input, [
        'suppressionPublicId',
    ]);

    return Object.freeze({
        suppressionPublicId: assertCommunicationPublicId(
            input.suppressionPublicId,
        ),
    });
}

/**
 * Structural precondition only.
 *
 * This function does not authenticate an administrator,
 * establish effective permissions or verify credentials.
 */
export function assertSuppressionManagementActorType(auth) {
    if (
        !auth ||
        typeof auth !== 'object' ||
        auth.actorType !== 'admin'
    ) {
        throw new TypeError(
            'Administrator authentication is required.',
        );
    }

    return true;
}

export function getSuppressionManagementPolicyCapabilities() {
    return Object.freeze({
        operationClassification: true,
        dedicatedPermissionDefinitions: true,
        administratorOnlyPolicy: true,
        freshCredentialRequirements: true,
        transactionalAuditRequirements: true,

        permissionCatalogueRegistered: true,
        permissionSeedIntegrationReady: true,
        freshAuthorityVerificationReady: false,
        credentialVerificationReady: false,
        assertionMutationReady: false,
        releaseMutationReady: false,
        historyMutationReady: false,

        // Implementation availability is distinct from
        // runtime verification and deployment readiness.
        managementServiceImplemented: true,
        freshAuthorityVerificationImplemented: true,
        credentialVerificationImplemented: true,
        assertionMutationImplemented: true,
        releaseMutationImplemented: true,
        historyMutationImplemented: true,
        transactionalAuditImplemented: true,
        runtimeContractVerified: false,
        httpActivationReady: false,
        automaticReleaseEnabled: false,
        deliveryActivationReady: false,
    });
}
