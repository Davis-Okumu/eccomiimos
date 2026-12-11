import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    COMMERCIAL_OPERATIONS as OP,
} from './commercial.permissions.js';

import {
    buildCommercialMutationIntent,
} from './commercial.intent.js';

import {
    hashCommercialMutationIntent,
} from './commercial.proof.policy.js';

export function isClearanceOperation(operation) {
    return operation === OP.CLEARANCE_APPROVE ||
        operation === OP.CLEARANCE_REVOKE;
}

export function normalizeClearanceProofIntent(
    operation,
    intent,
) {
    if (
        !isClearanceOperation(operation) ||
        !intent ||
        typeof intent !== 'object' ||
        Array.isArray(intent)
    ) {
        throw new AuthorizationError();
    }

    const fields = operation === OP.CLEARANCE_APPROVE
        ? [
            'type',
            'evidenceReference',
            'evidenceDigest',
            'validitySeconds',
        ]
        : [
            'evidenceId',
            'reasonCode',
        ];

    const expected = [
        'schemaVersion',
        'operation',
        ...fields,
    ];

    const keys = Reflect.ownKeys(intent);

    if (
        keys.length !== expected.length ||
        keys.some(key => !expected.includes(key))
    ) {
        throw new AuthorizationError();
    }

    const values = Object.create(null);

    for (const key of expected) {
        const descriptor =
            Object.getOwnPropertyDescriptor(
                intent,
                key,
            );

        if (
            !descriptor ||
            !Object.hasOwn(descriptor, 'value')
        ) {
            throw new AuthorizationError();
        }

        values[key] = descriptor.value;
    }

    if (
        values.schemaVersion !== '1' ||
        values.operation !== operation
    ) {
        throw new AuthorizationError();
    }

    const input = Object.create(null);

    for (const field of fields) {
        input[field] = values[field];
    }

    const canonical =
        buildCommercialMutationIntent(
            operation,
            input,
        );

    if (
        hashCommercialMutationIntent(canonical) !==
        hashCommercialMutationIntent(intent)
    ) {
        throw new AuthorizationError();
    }

    return canonical;
}

export function prepareCommercialProofIntent(
    operation,
    intent,
) {
    return isClearanceOperation(operation)
        ? normalizeClearanceProofIntent(
            operation,
            intent,
        )
        : intent;
}

export const CLEARANCE_PROOF_INTENT_CAPABILITIES =
    Object.freeze({
        explicitClearanceSchemas: true,
        unknownFieldRejection: true,
        accessorRejection: true,
        canonicalHashVerification: true,
        operationBinding: true,
        schemaVersionBinding: true,
        activationReady: false,
    });
