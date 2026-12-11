import {
    isClearanceOperation,
} from './sale.evidence.proof-intent.js';

import {
    assertClearanceTargetEligibility,
} from './sale.evidence.eligibility.js';

import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
} from './commercial.policy.js';

import {
    COMMERCIAL_OPERATIONS as OP,
    isHighRiskCommercialOperation,
} from './commercial.permissions.js';

import {
    assertProofHash,
} from './commercial.proof.policy.js';

import {
    assertCommercialTransaction,
} from './commercial.transaction.js';

import {
    findCommercialResourceLocator,
    lockCommercialEligibilityProperty,
    lockCommercialEligibilityResource,
    lockCommercialEligibilityUnit,
} from './commercial.eligibility.repository.js';

function rule(
    resourceType,
    statuses,
    {
        requireUnexpired = false,
        requireReservedInventory = true,
    } = {},
) {
    return Object.freeze({
        resourceType,
        statuses: Object.freeze(statuses),
        requireUnexpired,
        requireReservedInventory,
    });
}

/*
 * These rules establish preliminary resource eligibility.
 *
 * Financial sufficiency, allocation ownership, refunds,
 * installment balances, competing transactions and mutation
 * intent must still be checked by the mutation service.
 */
const RULES = Object.freeze({
    [OP.RESERVATION_CONFIRM]: rule(
        'reservation',
        ['pending'],
        { requireUnexpired: true },
    ),

    [OP.RESERVATION_RELEASE]: rule(
        'reservation',
        ['pending', 'confirmed'],
    ),

    [OP.DEPOSIT_ALLOCATE]: rule(
        'reservation',
        ['pending', 'confirmed'],
        { requireUnexpired: true },
    ),

    [OP.DEPOSIT_TRANSFER]: rule(
        'reservation',
        ['confirmed', 'converted'],
    ),

    [OP.SALE_CREATE]: rule(
        'reservation',
        ['confirmed'],
    ),

    [OP.SALE_COMPLETE]: rule(
        'sale',
        ['pending'],
    ),

    [OP.SALE_CANCEL]: rule(
        'sale',
        ['pending'],
    ),

    [OP.INSTALLMENT_ALLOCATE]: rule(
        'sale',
        ['pending'],
    ),

    [OP.ALLOCATION_REVERSE]: rule(
        'sale',
        ['pending'],
    ),
});

function assertSameId(left, right) {
    if (
        normalizeDatabaseId(left) !==
        normalizeDatabaseId(right)
    ) {
        throw new AuthorizationError();
    }
}

function assertResourceIdentity(
    resource,
    locator,
    property,
    target,
) {
    if (!resource || !locator || !property) {
        throw new AuthorizationError();
    }

    assertSameId(resource.id, locator.id);
    assertSameId(resource.property_id, property.id);
    assertSameId(locator.property_id, property.id);

    if (
        normalizePublicId(resource.public_id) !==
            normalizePublicId(target.resourceId) ||
        normalizeDatabaseId(resource.row_version) !==
            normalizeDatabaseId(target.resourceVersion)
    ) {
        throw new AuthorizationError();
    }

    normalizeDatabaseId(resource.client_id);
}

function assertResourceState(
    resource,
    property,
    policy,
) {
    if (
        property.archived_at != null ||
        !policy.statuses.includes(resource.status) ||
        resource.currency !== property.currency
    ) {
        throw new AuthorizationError();
    }

    if (
        policy.requireUnexpired &&
        Number(resource.is_expired) !== 0
    ) {
        throw new AuthorizationError();
    }
}

async function assertInventory(
    property,
    resource,
    policy,
    connection,
) {
    if (!policy.requireReservedInventory) {
        throw new AuthorizationError();
    }

    if (resource.property_unit_id == null) {
        if (property.status !== 'reserved') {
            throw new AuthorizationError();
        }

        return;
    }

    if (property.status !== 'available') {
        throw new AuthorizationError();
    }

    const unit =
        await lockCommercialEligibilityUnit(
            property.id,
            resource.property_unit_id,
            connection,
        );

    if (
        !unit ||
        unit.status !== 'reserved' ||
        unit.currency !== resource.currency
    ) {
        throw new AuthorizationError();
    }

    assertSameId(unit.property_id, property.id);
    assertSameId(unit.id, resource.property_unit_id);
}

export function getCommercialEligibilityRule(operation) {
    if (
        !isHighRiskCommercialOperation(operation) ||
        !Object.hasOwn(RULES, operation)
    ) {
        throw new AuthorizationError();
    }

    return RULES[operation];
}

export async function assertCommercialTargetEligibility({
    authorizationContext,
    identity,
    target,
    intent,
}, connection) {
    assertCommercialTransaction(connection);

    if (
        !authorizationContext ||
        !identity ||
        !target
    ) {
        throw new AuthorizationError();
    }

    normalizeDatabaseId(identity.administratorId);
    normalizeDatabaseId(identity.sessionId);
    assertProofHash(identity.sessionBindingHash);
    assertProofHash(target.intentHash);

    if (isClearanceOperation(target.operation)) {
        return assertClearanceTargetEligibility({
            target,
            intent,
        }, connection);
    }

    const policy =
        getCommercialEligibilityRule(
            target.operation,
        );

    const locator =
        await findCommercialResourceLocator(
            policy.resourceType,
            target.resourceId,
            connection,
        );

    if (!locator) {
        throw new AuthorizationError();
    }

    const property =
        await lockCommercialEligibilityProperty(
            locator.property_id,
            connection,
        );

    if (!property) {
        throw new AuthorizationError();
    }

    const resource =
        await lockCommercialEligibilityResource(
            policy.resourceType,
            target.resourceId,
            connection,
        );

    assertResourceIdentity(
        resource,
        locator,
        property,
        target,
    );

    assertResourceState(
        resource,
        property,
        policy,
    );

    await assertInventory(
        property,
        resource,
        policy,
        connection,
    );

    return true;
}

export const COMMERCIAL_ELIGIBILITY_CAPABILITIES =
    Object.freeze({
        explicitOperationAllowlist: true,
        reservationResourceEligibility: true,
        saleResourceEligibility: true,
        exactResourceVersionValidation: true,
        propertyRelationshipValidation: true,
        clientIdentifierValidation: true,
        propertyArchiveProtection: true,
        reservationExpiryProtection: true,
        reservedInventoryValidation: true,
        unitRelationshipValidation: true,
        currencyConsistencyValidation: true,
        coordinatorTransactionRequired: true,
        financialSufficiencyAuthorization: false,
        individualAllocationAuthorization: false,
        completeMutationIntentValidation: false,
        activationReady: false,
    });
