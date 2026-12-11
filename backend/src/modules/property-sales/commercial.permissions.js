import {
    COMMERCIAL_PERMISSIONS,
} from './commercial.policy.js';

import {
    assertRegisteredPropertyPermission,
} from '../properties/property.permissions.js';

import {
    AuthorizationError,
} from '../../errors/index.js';

const OPERATIONS = Object.freeze({
    OFFER_READ: 'offer.read',
    OFFER_REVIEW: 'offer.review',
    NEGOTIATION_CREATE: 'negotiation.create',
    NEGOTIATION_WITHDRAW: 'negotiation.withdraw',

    RESERVATION_CREATE: 'reservation.create',
    RESERVATION_CONFIRM: 'reservation.confirm',
    RESERVATION_RELEASE: 'reservation.release',

    SALE_READ: 'sale.read',
    SALE_CREATE: 'sale.create',
    SALE_COMPLETE: 'sale.complete',
    SALE_CANCEL: 'sale.cancel',

    DEPOSIT_READ: 'deposit.read',
    DEPOSIT_ALLOCATE: 'deposit.allocate',
    DEPOSIT_TRANSFER: 'deposit.transfer',

    INSTALLMENT_READ: 'installment.read',
    INSTALLMENT_ALLOCATE: 'installment.allocate',

    ALLOCATION_REVERSE: 'allocation.reverse',

    CLEARANCE_APPROVE: 'clearance.approve',
    CLEARANCE_REVOKE: 'clearance.revoke',

    EVIDENCE_SOURCE_REGISTER: 'evidence_source.register',
    EVIDENCE_SOURCE_VERIFY: 'evidence_source.verify',
    EVIDENCE_SOURCE_REVOKE: 'evidence_source.revoke',

    OWNERSHIP_READ: 'ownership.read',
});

export const COMMERCIAL_OPERATIONS = OPERATIONS;

const BASE_REQUIREMENTS = Object.freeze({
    [OPERATIONS.OFFER_READ]: ['READ'],
    [OPERATIONS.OFFER_REVIEW]: ['UPDATE'],
    [OPERATIONS.NEGOTIATION_CREATE]: ['UPDATE'],
    [OPERATIONS.NEGOTIATION_WITHDRAW]: ['UPDATE'],

    [OPERATIONS.RESERVATION_CREATE]: ['CREATE'],
    [OPERATIONS.RESERVATION_CONFIRM]: ['UPDATE'],
    [OPERATIONS.RESERVATION_RELEASE]: ['UPDATE'],

    [OPERATIONS.SALE_READ]: ['READ'],
    [OPERATIONS.SALE_CREATE]: ['CREATE'],
    [OPERATIONS.SALE_COMPLETE]: ['UPDATE'],
    [OPERATIONS.SALE_CANCEL]: ['UPDATE'],

    [OPERATIONS.DEPOSIT_READ]: ['READ'],
    [OPERATIONS.DEPOSIT_ALLOCATE]: ['UPDATE'],
    [OPERATIONS.DEPOSIT_TRANSFER]: ['UPDATE'],

    [OPERATIONS.INSTALLMENT_READ]: ['READ'],
    [OPERATIONS.INSTALLMENT_ALLOCATE]: ['UPDATE'],

    [OPERATIONS.ALLOCATION_REVERSE]: ['UPDATE'],

    [OPERATIONS.CLEARANCE_APPROVE]: ['UPDATE'],
    [OPERATIONS.CLEARANCE_REVOKE]: ['UPDATE'],

    [OPERATIONS.EVIDENCE_SOURCE_REGISTER]: ['UPDATE'],
    [OPERATIONS.EVIDENCE_SOURCE_VERIFY]: ['UPDATE'],
    [OPERATIONS.EVIDENCE_SOURCE_REVOKE]: ['UPDATE'],

    [OPERATIONS.OWNERSHIP_READ]: ['READ'],
});

const FINANCIAL_OPERATIONS = new Set([
    OPERATIONS.CLEARANCE_APPROVE,
    OPERATIONS.CLEARANCE_REVOKE,
    OPERATIONS.EVIDENCE_SOURCE_REGISTER,
    OPERATIONS.EVIDENCE_SOURCE_VERIFY,
    OPERATIONS.EVIDENCE_SOURCE_REVOKE,
    OPERATIONS.RESERVATION_CONFIRM,
    OPERATIONS.RESERVATION_RELEASE,
    OPERATIONS.SALE_CREATE,
    OPERATIONS.SALE_COMPLETE,
    OPERATIONS.SALE_CANCEL,
    OPERATIONS.DEPOSIT_READ,
    OPERATIONS.DEPOSIT_ALLOCATE,
    OPERATIONS.DEPOSIT_TRANSFER,
    OPERATIONS.INSTALLMENT_READ,
    OPERATIONS.INSTALLMENT_ALLOCATE,
    OPERATIONS.ALLOCATION_REVERSE,
]);

const HIGH_RISK_OPERATIONS = new Set([
    OPERATIONS.CLEARANCE_APPROVE,
    OPERATIONS.CLEARANCE_REVOKE,
    OPERATIONS.EVIDENCE_SOURCE_REGISTER,
    OPERATIONS.EVIDENCE_SOURCE_VERIFY,
    OPERATIONS.EVIDENCE_SOURCE_REVOKE,
    OPERATIONS.RESERVATION_CONFIRM,
    OPERATIONS.RESERVATION_RELEASE,
    OPERATIONS.SALE_CREATE,
    OPERATIONS.SALE_COMPLETE,
    OPERATIONS.SALE_CANCEL,
    OPERATIONS.DEPOSIT_ALLOCATE,
    OPERATIONS.DEPOSIT_TRANSFER,
    OPERATIONS.INSTALLMENT_ALLOCATE,
    OPERATIONS.ALLOCATION_REVERSE,
]);

export function assertCommercialOperation(operation) {
    if (
        typeof operation !== 'string' ||
        !Object.hasOwn(BASE_REQUIREMENTS, operation)
    ) {
        throw new AuthorizationError();
    }

    return operation;
}

function validatePermission(code) {
    if (
        typeof code !== 'string' ||
        !/^[a-z][a-z0-9_-]*\.[a-z][a-z0-9_-]*$/.test(code)
    ) {
        throw new AuthorizationError();
    }

    assertRegisteredPropertyPermission(code);

    return code;
}

export function isFinancialCommercialOperation(operation) {
    return FINANCIAL_OPERATIONS.has(
        assertCommercialOperation(operation),
    );
}

export function isHighRiskCommercialOperation(operation) {
    return HIGH_RISK_OPERATIONS.has(
        assertCommercialOperation(operation),
    );
}

export function createCommercialPermissionRegistry({
    financialPermissions,
} = {}) {
    if (
        !financialPermissions ||
        typeof financialPermissions !== 'object' ||
        Array.isArray(financialPermissions)
    ) {
        throw new TypeError(
            'Explicit financial permission mappings required.',
        );
    }

    const base = Object.freeze({
        READ: validatePermission(
            COMMERCIAL_PERMISSIONS.READ,
        ),

        CREATE: validatePermission(
            COMMERCIAL_PERMISSIONS.CREATE,
        ),

        UPDATE: validatePermission(
            COMMERCIAL_PERMISSIONS.UPDATE,
        ),
    });

    const mappings = Object.create(null);

    for (const operation of Object.values(OPERATIONS)) {
        const requirements = BASE_REQUIREMENTS[operation]
            .map(key => base[key]);

        if (FINANCIAL_OPERATIONS.has(operation)) {
            const additional =
                financialPermissions[operation];

            if (
                !Array.isArray(additional) ||
                additional.length === 0 ||
                additional.length > 10
            ) {
                throw new TypeError(
                    `Financial permissions missing: ${operation}.`,
                );
            }

            const validated = additional.map(
                validatePermission,
            );

            if (
                !validated.some(code =>
                    !Object.values(base).includes(code),
                )
            ) {
                throw new TypeError(
                    `Independent financial permission required: ${operation}.`,
                );
            }

            requirements.push(...validated);
        }

        mappings[operation] = Object.freeze([
            ...new Set(requirements),
        ]);
    }

    for (const operation of Object.keys(financialPermissions)) {
        if (!FINANCIAL_OPERATIONS.has(operation)) {
            throw new TypeError(
                'Unexpected financial permission mapping.',
            );
        }
    }

    Object.freeze(mappings);

    return Object.freeze({
        getRequiredPermissions(operation) {
            return mappings[
                assertCommercialOperation(operation)
            ];
        },

        isFinancialOperation:
            isFinancialCommercialOperation,

        isHighRiskOperation:
            isHighRiskCommercialOperation,
    });
}

export const COMMERCIAL_PERMISSION_CAPABILITIES =
    Object.freeze({
        canonicalRegistryValidation: true,
        explicitOperationMapping: true,
        independentFinancialPermissions: true,
        highRiskOperationClassification: true,
        implicitPermissionFallback: false,
        wildcardPermissionFallback: false,
        activationReady: false,
    });
