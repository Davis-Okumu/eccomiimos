import {
    CLEARANCE_APPROVAL_INTENT_FIELDS,
    CLEARANCE_REVOCATION_INTENT_FIELDS,
} from './sale.evidence.intent.js';

import { createHash } from 'node:crypto';

import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    normalizePublicId,
    normalizeDatabaseId,
    normalizeMoney,
    normalizeCurrency,
    moneyUnits,
} from './commercial.policy.js';

import {
    COMMERCIAL_OPERATIONS as OP,
} from './commercial.permissions.js';

import {
    hashCommercialMutationIntent,
    normalizeCommercialProofTarget,
} from './commercial.proof.policy.js';

function positiveAmount(value) {
    const amount = normalizeMoney(value);

    if (moneyUnits(amount) <= 0n) {
        throw new AuthorizationError();
    }

    return amount;
}

function requiredReason(value) {
    if (
        typeof value !== 'string' ||
        value.trim().length === 0 ||
        value.trim().length > 1000
    ) {
        throw new AuthorizationError();
    }

    return value.trim();
}

function normalizeFields(input, fields) {
    if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input)
    ) {
        throw new AuthorizationError();
    }

    const keys = Object.keys(input);

    if (
        keys.length !== Object.keys(fields).length ||
        keys.some(key => !Object.hasOwn(fields, key))
    ) {
        throw new AuthorizationError();
    }

    const result = {};

    for (const [key, normalize] of Object.entries(fields)) {
        const descriptor =
            Object.getOwnPropertyDescriptor(input, key);

        if (
            !descriptor ||
            !Object.hasOwn(descriptor, 'value')
        ) {
            throw new AuthorizationError();
        }

        result[key] = normalize(descriptor.value);
    }

    return result;
}

const id = normalizePublicId;
const version = normalizeDatabaseId;
const amount = positiveAmount;
const currency = normalizeCurrency;
const reason = requiredReason;

const MAXIMUM_TRANSFER_INTENT_ITEMS = 10000;

function compareDatabaseIds(left, right) {
    const a = BigInt(left);
    const b = BigInt(right);

    return a < b ? -1 : a > b ? 1 : 0;
}

function normalizeTransferDistribution(input) {
    if (
        !Array.isArray(input) ||
        input.length === 0 ||
        input.length > MAXIMUM_TRANSFER_INTENT_ITEMS
    ) {
        throw new AuthorizationError();
    }

    const distribution = [];
    const identities = new Set();

    for (let index = 0; index < input.length; index++) {
        const descriptor =
            Object.getOwnPropertyDescriptor(
                input,
                String(index),
            );

        if (
            !descriptor ||
            !Object.hasOwn(descriptor, 'value')
        ) {
            throw new AuthorizationError();
        }

        const item = normalizeFields(
            descriptor.value,
            {
                sourceAllocationId: id,
                paymentId: id,
                installmentId: version,
                amount,
            },
        );

        const key =
            `${item.sourceAllocationId}:${item.installmentId}`;

        if (identities.has(key)) {
            throw new AuthorizationError();
        }

        identities.add(key);
        distribution.push(Object.freeze(item));
    }

    distribution.sort((left, right) => {
        if (
            left.sourceAllocationId !==
            right.sourceAllocationId
        ) {
            return left.sourceAllocationId <
                right.sourceAllocationId ? -1 : 1;
        }

        return compareDatabaseIds(
            left.installmentId,
            right.installmentId,
        );
    });

    return Object.freeze(distribution);
}

function assertTransferIntentConsistency(intent) {
    let total = 0n;
    const sourcePayments = new Map();

    for (const item of intent.distribution) {
        const existingPayment =
            sourcePayments.get(item.sourceAllocationId);

        if (
            existingPayment !== undefined &&
            existingPayment !== item.paymentId
        ) {
            throw new AuthorizationError();
        }

        sourcePayments.set(
            item.sourceAllocationId,
            item.paymentId,
        );

        total += moneyUnits(item.amount);
    }

    if (total !== moneyUnits(intent.amount)) {
        throw new AuthorizationError();
    }
}

/*
 * Canonical intent contracts for financial operations.
 *
 * These are internal contracts. HTTP request validation and
 * service-specific financial validation remain separate.
 */
const INTENT_FIELDS = Object.freeze({
    [OP.CLEARANCE_APPROVE]:
        CLEARANCE_APPROVAL_INTENT_FIELDS,

    [OP.CLEARANCE_REVOKE]:
        CLEARANCE_REVOCATION_INTENT_FIELDS,

    [OP.DEPOSIT_ALLOCATE]: Object.freeze({
        requestId: id,
        paymentId: id,
        amount,
        currency,
    }),

    [OP.RESERVATION_CONFIRM]: Object.freeze({
        requiredDeposit: normalizeMoney,
        verifiedDeposit: normalizeMoney,
        currency,
    }),

    [OP.RESERVATION_RELEASE]: Object.freeze({
        reason,
    }),

    [OP.DEPOSIT_TRANSFER]: Object.freeze({
        saleId: id,
        saleRowVersion: version,
        reservationId: id,
        amount,
        currency,
        distribution: normalizeTransferDistribution,
    }),

    [OP.INSTALLMENT_ALLOCATE]: Object.freeze({
        paymentId: id,
        installmentId: version,
        amount,
        currency,
    }),

    [OP.ALLOCATION_REVERSE]: Object.freeze({
        allocationId: id,
        paymentId: id,
        amount,
        currency,
        reason,
    }),

    [OP.SALE_CREATE]: Object.freeze({
        termsId: id,
        agreedAmount: amount,
        currency,
        installmentPlanHash: value => {
            if (
                typeof value !== 'string' ||
                !/^[a-f0-9]{64}$/i.test(value)
            ) {
                throw new AuthorizationError();
            }

            return value.toLowerCase();
        },
    }),

    [OP.SALE_COMPLETE]: Object.freeze({
        settledAmount: amount,
        currency,
    }),

    [OP.SALE_CANCEL]: Object.freeze({
        reason,
    }),
});

export function buildCommercialMutationIntent(
    operation,
    input,
) {
    if (!Object.hasOwn(INTENT_FIELDS, operation)) {
        throw new AuthorizationError();
    }

    const fields = normalizeFields(
        input,
        INTENT_FIELDS[operation],
    );

    let intent;

    if (operation === OP.DEPOSIT_TRANSFER) {
        assertTransferIntentConsistency(fields);

        const {
            distribution,
            ...binding
        } = fields;

        const canonicalDistribution = JSON.stringify(
            distribution.map(item => [
                item.sourceAllocationId,
                item.paymentId,
                item.installmentId,
                item.amount,
            ]),
        );

        const distributionHash = createHash('sha256')
            .update(
                'eccomiimos:deposit-transfer-distribution:v1:',
                'utf8',
            )
            .update(canonicalDistribution, 'utf8')
            .digest('hex');

        intent = Object.freeze({
            schemaVersion: '3',
            operation,
            ...binding,
            distributionCount: distribution.length,
            distributionHash,
        });
    } else {
        intent = Object.freeze({
            schemaVersion: '1',
            operation,
            ...fields,
        });
    }

    hashCommercialMutationIntent(intent);

    return intent;
}

export function buildCommercialMutationTarget({
    operation,
    resourceId,
    resourceVersion,
    input,
}) {
    const intent = buildCommercialMutationIntent(
        operation,
        input,
    );

    const target = Object.freeze({
        operation,
        resourceId: normalizePublicId(resourceId),
        resourceVersion:
            normalizeDatabaseId(resourceVersion),
        intent,
    });

    normalizeCommercialProofTarget(target);

    return target;
}

export const COMMERCIAL_INTENT_CAPABILITIES =
    Object.freeze({
        explicitOperationSchemas: true,
        unknownFieldRejection: true,
        accessorRejection: true,
        exactDecimalNormalization: true,
        resourceVersionBinding: true,
        paymentIdentityBinding: true,
        allocationIdentityBinding: true,
        reasonBinding: true,
        schemaVersioning: true,
        serviceIntegrationComplete: false,
        activationReady: false,
    });
