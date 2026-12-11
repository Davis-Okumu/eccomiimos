import {
    createAuthoritativeEvidenceVerification,
} from './sale.evidence.authority.js';

import {
    createClearanceAuthorizationAdapters,
} from './sale.evidence.authorization.js';

import {
    createComposedCommercialSecurity,
    COMMERCIAL_ACTIVATION_ENABLED,
} from './commercial.composition.js';

import {
    createSaleApplication,
} from './sale.application.js';

import {
    createPersistedSaleEvidenceVerifiers,
} from './sale.evidence.service.js';

import {
    createClearanceAdministration,
} from './sale.evidence.admin.service.js';

import {
    createClearanceActorBinding,
} from './sale.evidence.actor.js';

export function createPersistedSaleApplication({
    security = createComposedCommercialSecurity(),

    evidenceAuthority,
} = {}) {
    const {
        verifyAuthoritativeEvidence,
        verifyApprovalEvidence,
    } = createAuthoritativeEvidenceVerification(
        evidenceAuthority,
    );

    const authorization =
        createClearanceAuthorizationAdapters({
            security,
        });
    const actorBinding =
        createClearanceActorBinding({
            assertFreshOperationAuthorization:
                security.assertFreshOperationAuthorization,
        });

    const evidence =
        createPersistedSaleEvidenceVerifiers({
            verifyAuthoritativeEvidence,

            resolveExecutingAdministrator:
                actorBinding.resolve,
        });

    const administration =
        createClearanceAdministration({
            authorizeClearanceAdministrator:
                authorization.authorizeClearanceAdministrator,

            assertClearanceMutationProof:
                authorization.assertClearanceMutationProof,

            verifyApprovalEvidence,
        });

    const application = createSaleApplication({
        security,

        withClearanceActor:
            actorBinding.withBoundActor,

        verifyConversionEvidence:
            evidence.verifyConversionEvidence,

        verifyLegalCompletionEvidence:
            evidence.verifyLegalCompletionEvidence,

        verifyExternalFinancialEvidence:
            evidence.verifyExternalFinancialEvidence,

        verifyOwnershipTransferEvidence:
            evidence.verifyOwnershipTransferEvidence,
    });

    return Object.freeze({
        security,

        sales: application.sales,

        lifecycle: application.lifecycle,

        clearanceAdministration:
            administration,


        activationEnabled:
            COMMERCIAL_ACTIVATION_ENABLED,
    });
}

export const PERSISTED_SALE_APPLICATION_CAPABILITIES =
    Object.freeze({
        sharedCommercialSecurity: true,
        persistedEvidenceVerifiers: true,
        clearanceAdministration: true,
        transactionActorBinding: true,
        explicitAuthoritativeEvidenceDependencies: true,
        explicitMutationAuthorizationDependencies: true,
        administratorForeignKeysPrepared: true,
        lifecycleActorBindingIntegrated: true,
        sharedEvidenceIntegrityVerification: true,
        domainSpecificEvidenceVerification: true,
        concreteEvidenceSourceVerification: false,
        concreteClearancePermissionRegistration: true,
        concreteClearanceAuthorization: true,
        httpInterfacesRegistered: false,
        activationReady: false,
    });
