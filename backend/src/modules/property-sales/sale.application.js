import {
    createComposedCommercialSecurity,
    COMMERCIAL_ACTIVATION_ENABLED,
} from './commercial.composition.js';

import {
    createComposedSaleServices,
} from './sale.composition.js';

import {
    createSaleAuditAdapters,
} from './sale.audit.js';

import {
    createSaleClearanceAdapters,
} from './sale.clearance.service.js';

/*
 * One commercial security instance is shared across
 * proof issuance, audit and sale mutation services.
 *
 * This is an internal application composition.
 * It does not register routes or activate mutations.
 */
export function createSaleApplication({
    security = createComposedCommercialSecurity(),

    verifyConversionEvidence,
    verifyLegalCompletionEvidence,
    verifyExternalFinancialEvidence,
    verifyOwnershipTransferEvidence,
    withClearanceActor,
} = {}) {
    const clearance =
        createSaleClearanceAdapters({
            verifyConversionEvidence,
            verifyLegalCompletionEvidence,
            verifyExternalFinancialEvidence,
            verifyOwnershipTransferEvidence,
        });

    const audit =
        createSaleAuditAdapters({
            security,
        });

    const services =
        createComposedSaleServices({
            security,

            assertSaleConversionEligibility:
                clearance.assertSaleConversionEligibility,

            assertLegalCompletionReadiness:
                clearance.assertLegalCompletionReadiness,

            assertExternalFinancialClearance:
                clearance.assertExternalFinancialClearance,

            assertOwnershipTransferEligibility:
                clearance.assertOwnershipTransferEligibility,

            recordSaleAudit:
                audit.recordSaleAudit,

            recordTransferAudit:
                audit.recordTransferAudit,

            recordSaleFinalizationAudit:
                audit.recordSaleFinalizationAudit,

            withClearanceActor,
        });

    return Object.freeze({
        security,

        sales:
            services.sales,

        lifecycle:
            services.lifecycle,

        activationEnabled:
            COMMERCIAL_ACTIVATION_ENABLED,
    });
}

export const SALE_APPLICATION_CAPABILITIES =
    Object.freeze({
        sharedCommercialSecurity: true,
        composedSaleServices: true,
        concreteTransactionalAudit: true,
        mandatoryClearanceBoundary: true,
        explicitEvidenceDependencies: true,
        administratorSaleServices: true,
        customerSaleServices: true,
        httpInterfacesRegistered: false,
        evidenceRepositoriesInstalled: false,
        activationReady: false,
    });
