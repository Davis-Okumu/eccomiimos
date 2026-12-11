import {
    BadRequestError,
} from '../../errors/validation.error.js';

import {
    COMMERCIAL_LIMITS,
    normalizePublicId,
    normalizeDatabaseId,
    normalizeCurrency,
    assertPositiveMoney,
} from './commercial.policy.js';

function assertObject(input, allowedKeys) {
    if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input)
    ) {
        throw new BadRequestError('Invalid request body.');
    }

    for (const key of Object.keys(input)) {
        if (!allowedKeys.includes(key)) {
            throw new BadRequestError(
                'Unexpected request field.',
            );
        }
    }
}

function optionalText(value, maximum) {
    if (value === undefined || value === null) {
        return null;
    }

    if (
        typeof value !== 'string' ||
        value.length > maximum
    ) {
        throw new BadRequestError('Invalid text field.');
    }

    return value.trim() || null;
}

export function validateOfferSubmission(input) {
    assertObject(input, [
        'propertyId',
        'unitId',
        'amount',
        'currency',
        'message',
    ]);

    return Object.freeze({
        propertyId: normalizePublicId(
            input.propertyId,
        ),

        unitId: input.unitId == null
            ? null
            : normalizePublicId(input.unitId),

        amount: assertPositiveMoney(input.amount),

        currency: normalizeCurrency(input.currency),

        message: optionalText(
            input.message,
            COMMERCIAL_LIMITS.maximumMessageLength,
        ),
    });
}

export function validateOfferWithdrawal(input) {
    assertObject(input, ['rowVersion']);

    return Object.freeze({
        rowVersion: normalizeDatabaseId(
            input.rowVersion,
        ),
    });
}

export function validateAdministratorOfferMutation(input) {
    assertObject(input, [
        'rowVersion',
        'status',
        'internalNotes',
    ]);

    if (
        !['under_review', 'rejected'].includes(
            input.status,
        )
    ) {
        throw new BadRequestError(
            'Unsupported administrator offer operation.',
        );
    }

    return Object.freeze({
        rowVersion: normalizeDatabaseId(
            input.rowVersion,
        ),

        status: input.status,

        internalNotes: optionalText(
            input.internalNotes,
            COMMERCIAL_LIMITS.maximumNotesLength,
        ),
    });
}

function paginationInteger(value, fallback, maximum) {
    if (value === undefined) {
        return fallback;
    }

    if (
        typeof value !== 'string' &&
        typeof value !== 'number'
    ) {
        throw new BadRequestError('Invalid pagination.');
    }

    if (!/^[0-9]+$/.test(String(value))) {
        throw new BadRequestError('Invalid pagination.');
    }

    const result = Number(value);

    if (
        !Number.isSafeInteger(result) ||
        result < 0 ||
        result > maximum
    ) {
        throw new BadRequestError('Invalid pagination.');
    }

    return result;
}

export function validateOfferPagination(input = {}) {
    assertObject(input, ['limit', 'offset']);

    const limit = paginationInteger(
        input.limit,
        25,
        COMMERCIAL_LIMITS.maximumPageSize,
    );

    if (limit === 0) {
        throw new BadRequestError(
            'Page size must be positive.',
        );
    }

    return Object.freeze({
        limit,

        offset: paginationInteger(
            input.offset,
            0,
            COMMERCIAL_LIMITS.maximumOffset,
        ),
    });
}
