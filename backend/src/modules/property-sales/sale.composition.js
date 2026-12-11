import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    COMMERCIAL_OPERATIONS as OP,
} from './commercial.permissions.js';

import {
    COMMERCIAL_PERMISSIONS,
} from './commercial.policy.js';

import {
    createSaleService,
} from './sale.service.js';

import {
    createSaleLifecycleService,
} from './sale.lifecycle.service.js';

import {
    createSaleAuthorizationAdapters,
} from './sale.authorization.service.js';

import {
    createReservationDepositTransferAdapter,
} from './reservation.deposit.transfer.service.js';

import {
    COMMERCIAL_ACTIVATION_ENABLED,
} from './commercial.composition.js';

function requireFunction(value, name) {
    if (typeof value !== 'function') {
        throw new TypeError(
            `${name} is required.`,
        );
    }

    return value;
}

/*
 * Receives the existing shared commercial security
 * instance. Never creates another authorization boundary.
 *
 * Audit, eligibility and legal clearance adapters must
 * be supplied by the trusted application composition.
 */
export function createComposedSaleServices({
    security,
    assertSaleConversionEligibility,
    assertLegalCompletionReadiness,
    assertExternalFinancialClearance,
    assertOwnershipTransferEligibility,
    recordSaleAudit,
    recordTransferAudit,
    recordSaleFinalizationAudit,
    withClearanceActor,
} = {}) {
    if (!security) {
        throw new TypeError(
            'Shared commercial security required.',
        );
    }

    for (const name of [
        'authorizeAdministratorOperation',
        'authorizeClient',
        'assertFreshOperationAuthorization',
        'authorizeResourceMutation',
        'assertFinalizationAuthorization',
    ]) {
        requireFunction(
            security[name],
            name,
        );
    }

    const dependencies = {
        assertSaleConversionEligibility,
        assertLegalCompletionReadiness,
        assertExternalFinancialClearance,
        assertOwnershipTransferEligibility,
        recordSaleAudit,
        recordTransferAudit,
        recordSaleFinalizationAudit,
        withClearanceActor,
    };

    for (
        const [name, dependency]
        of Object.entries(dependencies)
    ) {
        requireFunction(dependency, name);
    }

    const authorization =
        createSaleAuthorizationAdapters(
            security,
        );

    const reconcileReservationDeposit =
        createReservationDepositTransferAdapter({
            assertTransferAuthorization:
                authorization.consumeInitialDepositAuthority,

            recordTransferAudit,
        });

    async function authorizeSaleAdministrator(
        context,
        permission,
        options,
    ) {
        if (
            options?.requiredScope !== 'all'
        ) {
            throw new AuthorizationError();
        }

        if (
            permission ===
            COMMERCIAL_PERMISSIONS.READ
        ) {
            return security.authorizeAdministratorOperation(
                context,
                OP.SALE_READ,
            );
        }

        if (
            permission ===
            COMMERCIAL_PERMISSIONS.UPDATE
        ) {
            return security.authorizeAdministratorOperation(
                context,
                OP.SALE_CREATE,
            );
        }

        throw new AuthorizationError();
    }

    /*
     * Finalization uses its own operation-specific
     * authorization rather than sale creation permissions.
     * The lifecycle service subsequently performs fresh
     * authorization inside the commercial transaction.
     */
    async function authorizeLifecycleAdministrator(
        context,
        permission,
        options,
    ) {
        if (
            permission !==
                COMMERCIAL_PERMISSIONS.UPDATE ||
            options?.requiredScope !== 'all'
        ) {
            throw new AuthorizationError();
        }

        return security.authorizeAdministratorOperation(
            context,
            OP.SALE_READ,
        );
    }

    const sales = createSaleService({
        authorizeAdministrator:
            authorizeSaleAdministrator,

        authorizeClient:
            security.authorizeClient,

        assertSaleConversionEligibility,

        assertSaleCreationAuthorization:
            authorization.assertSaleCreationAuthorization,

        reconcileReservationDeposit,

        clearConversionAuthority:
            authorization.clearConversionAuthority,

        recordSaleAudit,
        withClearanceActor,
    });

    const lifecycle =
        createSaleLifecycleService({
            authorizeAdministrator:
                authorizeLifecycleAdministrator,

            assertFreshFinalizationAuthorization:
                security.assertFreshOperationAuthorization,

            assertFinalizationAuthorization:
                authorization.assertFinalizationAuthorization,

            assertLegalCompletionReadiness,
            assertExternalFinancialClearance,
            assertOwnershipTransferEligibility,
            recordSaleFinalizationAudit,
            withClearanceActor,
        });

    return Object.freeze({
        sales,
        lifecycle,

        activationEnabled:
            COMMERCIAL_ACTIVATION_ENABLED,
    });
}

export const SALE_COMPOSITION_CAPABILITIES =
    Object.freeze({
        sharedSecurityInstance: true,
        sharedConversionAuthority: true,
        concreteSaleAuthorization: true,
        concreteDepositReconciliation: true,
        persistedInstallmentPlanBinding: true,
        guaranteedAuthorityCleanup: true,
        commercialFinalizationTransaction: true,
        freshFinalizationAuthorization: true,
        canonicalFinalizationProof: true,
        explicitAuditDependencies: true,
        explicitLegalClearanceDependencies: true,
        independentAuthorizationBoundary: false,
        unconditionalAuthorizationCallbacks: false,
        standaloneDepositTransfers: false,
        httpInterfacesRegistered: false,
        activationReady: false,
    });
