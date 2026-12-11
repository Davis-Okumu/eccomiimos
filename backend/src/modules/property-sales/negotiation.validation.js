import {
    BadRequestError,
} from '../../errors/validation.error.js';

import {
    normalizeDatabaseId,
    normalizeCurrency,
    assertPositiveMoney,
} from './commercial.policy.js';

export const NEGOTIATION_LIMITS = Object.freeze({
    validityHours: 24,
    maximumRounds: 100,
    maximumMessageLength: 4000,
});

function strictObject(input, keys) {
    if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input) ||
        Object.keys(input).some(
            (key) => !keys.includes(key),
        )
    ) {
        throw new BadRequestError(
            'Invalid negotiation request.',
        );
    }
}

export function validateCounterOffer(input) {
    strictObject(input, [
        'offerRowVersion',
        'amount',
        'currency',
        'message',
    ]);

    const message = input.message ?? null;

    if (
        message !== null &&
        (
            typeof message !== 'string' ||
            message.length >
                NEGOTIATION_LIMITS.maximumMessageLength
        )
    ) {
        throw new BadRequestError(
            'Invalid counteroffer message.',
        );
    }

    return Object.freeze({
        offerRowVersion: normalizeDatabaseId(
            input.offerRowVersion,
        ),
        amount: assertPositiveMoney(input.amount),
        currency: normalizeCurrency(input.currency),
        message: message?.trim() || null,
    });
}

export function validateNegotiationResponse(input) {
    strictObject(input, [
        'offerRowVersion',
        'negotiationRowVersion',
        'decision',
    ]);

    if (!['accepted', 'rejected'].includes(input.decision)) {
        throw new BadRequestError(
            'Invalid negotiation decision.',
        );
    }

    return Object.freeze({
        offerRowVersion: normalizeDatabaseId(
            input.offerRowVersion,
        ),
        negotiationRowVersion: normalizeDatabaseId(
            input.negotiationRowVersion,
        ),
        decision: input.decision,
    });
}

export function validateNegotiationWithdrawal(input) {
    strictObject(input, [
        'offerRowVersion',
        'negotiationRowVersion',
    ]);

    return Object.freeze({
        offerRowVersion: normalizeDatabaseId(
            input.offerRowVersion,
        ),
        negotiationRowVersion: normalizeDatabaseId(
            input.negotiationRowVersion,
        ),
    });
}
