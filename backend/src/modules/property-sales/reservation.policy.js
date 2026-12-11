import {
    BadRequestError,
} from '../../errors/validation.error.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
    normalizeMoney,
    moneyUnits,
    assertPositiveMoney,
} from './commercial.policy.js';

export const RESERVATION_STATUS = Object.freeze({
    PENDING: 'pending',
    CONFIRMED: 'confirmed',
    CANCELLED: 'cancelled',
    EXPIRED: 'expired',
    CONVERTED: 'converted',
});

export const RESERVATION_LIMITS = Object.freeze({
    defaultValidityHours: 48,
    minimumValidityHours: 1,
    maximumValidityHours: 168,
    maximumReasonLength: 500,
    maximumExpirationBatch: 100,
});

function assertObject(input, keys) {
    if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input) ||
        Object.keys(input).some(
            (key) => !keys.includes(key),
        )
    ) {
        throw new BadRequestError(
            'Invalid reservation request.',
        );
    }
}

export function validateReservationAcceptance(input) {
    assertObject(input, [
        'offerRowVersion',
        'negotiationId',
        'depositAmount',
        'validityHours',
    ]);

    const validityHours =
        input.validityHours ??
        RESERVATION_LIMITS.defaultValidityHours;

    if (
        !Number.isSafeInteger(validityHours) ||
        validityHours <
            RESERVATION_LIMITS.minimumValidityHours ||
        validityHours >
            RESERVATION_LIMITS.maximumValidityHours
    ) {
        throw new BadRequestError(
            'Invalid reservation validity period.',
        );
    }

    return Object.freeze({
        offerRowVersion: normalizeDatabaseId(
            input.offerRowVersion,
        ),

        negotiationId: input.negotiationId == null
            ? null
            : normalizePublicId(input.negotiationId),

        depositAmount: normalizeMoney(
            input.depositAmount ?? '0',
        ),

        validityHours,
    });
}

export function validateReservationCancellation(input) {
    assertObject(input, [
        'rowVersion',
        'reason',
    ]);

    if (
        typeof input.reason !== 'string' ||
        input.reason.trim().length === 0 ||
        input.reason.length >
            RESERVATION_LIMITS.maximumReasonLength
    ) {
        throw new BadRequestError(
            'A valid cancellation reason is required.',
        );
    }

    return Object.freeze({
        rowVersion: normalizeDatabaseId(
            input.rowVersion,
        ),

        reason: input.reason.trim(),
    });
}

export function validateExpirationBatchSize(value = 25) {
    if (
        !Number.isSafeInteger(value) ||
        value < 1 ||
        value > RESERVATION_LIMITS.maximumExpirationBatch
    ) {
        throw new BadRequestError(
            'Invalid expiration batch size.',
        );
    }

    return value;
}

export function resolveAcceptedTerms(
    offer,
    rounds,
    negotiationId,
) {
    if (
        !offer ||
        !Array.isArray(rounds) ||
        rounds.length > 100
    ) {
        throw new Error(
            'Invalid commercial negotiation state.',
        );
    }

    const accepted = rounds.filter(
        (round) => round.status === 'accepted',
    );

    if (accepted.length > 1) {
        throw new Error(
            'Conflicting accepted negotiations.',
        );
    }

    const pending = rounds.filter(
        (round) =>
            round.status === 'pending' &&
            Number(round.is_expired) === 0,
    );

    if (pending.length > 0) {
        throw new BadRequestError(
            'An unresolved counteroffer exists.',
        );
    }

    if (negotiationId === null) {
        if (accepted.length > 0) {
            throw new BadRequestError(
                'Accepted negotiated terms must be used.',
            );
        }

        return Object.freeze({
            negotiationId: null,
            amount: assertPositiveMoney(
                offer.offer_amount,
            ),
            currency: offer.currency,
        });
    }

    const selected = accepted.find(
        (round) => round.public_id === negotiationId,
    );

    if (
        !selected ||
        selected.currency !== offer.currency
    ) {
        throw new BadRequestError(
            'Accepted negotiation not found.',
        );
    }

    return Object.freeze({
        negotiationId: selected.public_id,
        amount: assertPositiveMoney(selected.amount),
        currency: selected.currency,
    });
}

export function assertReservationDeposit(
    depositAmount,
    agreedAmount,
) {
    if (
        moneyUnits(depositAmount) >
        moneyUnits(agreedAmount)
    ) {
        throw new BadRequestError(
            'Deposit cannot exceed the agreed amount.',
        );
    }

    return true;
}

export function assertReservationProperty(property) {
    if (
        !property ||
        property.status !== 'available' ||
        property.visibility !== 'public' ||
        property.archived_at !== null ||
        Number(property.is_published) !== 1
    ) {
        throw new BadRequestError(
            'Property is unavailable for reservation.',
        );
    }

    return true;
}

export function assertReservationVersion(
    reservation,
    version,
) {
    if (
        String(reservation.row_version) !== version
    ) {
        throw new BadRequestError(
            'Reservation has changed. Refresh and retry.',
        );
    }

    return true;
}

export function assertReservationRelease(
    reservation,
    nextStatus,
) {
    if (
        !['cancelled', 'expired'].includes(nextStatus) ||
        reservation.status !== 'pending' ||
        reservation.released_at !== null
    ) {
        throw new BadRequestError(
            'Reservation cannot be released.',
        );
    }

    if (
        nextStatus === 'expired' &&
        Number(reservation.is_expired) !== 1
    ) {
        throw new BadRequestError(
            'Reservation has not expired.',
        );
    }

    return true;
}
