import {
    BadRequestError,
} from '../../errors/validation.error.js';

export const OFFER_STATUS = Object.freeze({
    PENDING: 'pending',
    UNDER_REVIEW: 'under_review',
    ACCEPTED: 'accepted',
    REJECTED: 'rejected',
    WITHDRAWN: 'withdrawn',
    EXPIRED: 'expired',
});

export const COMMERCIAL_PERMISSIONS = Object.freeze({
    READ: 'property-sales.read',
    CREATE: 'property-sales.create',
    UPDATE: 'property-sales.update',
});

export const COMMERCIAL_LIMITS = Object.freeze({
    offerValidityHours: 72,
    maximumMessageLength: 4000,
    maximumNotesLength: 4000,
    maximumPageSize: 100,
    maximumOffset: 100000,
});

const MAX_DATABASE_ID = 18446744073709551615n;

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function normalizePublicId(value) {
    if (typeof value !== 'string') {
        throw new BadRequestError('Invalid public identifier.');
    }

    const normalized = value.toLowerCase();

    if (!UUID_PATTERN.test(normalized)) {
        throw new BadRequestError('Invalid public identifier.');
    }

    return normalized;
}

export function normalizeDatabaseId(value) {
    if (
        typeof value !== 'string' &&
        !Number.isSafeInteger(value)
    ) {
        throw new BadRequestError('Invalid database identifier.');
    }

    const normalized = String(value);

    if (!/^[1-9][0-9]{0,19}$/.test(normalized)) {
        throw new BadRequestError('Invalid database identifier.');
    }

    if (BigInt(normalized) > MAX_DATABASE_ID) {
        throw new BadRequestError('Database identifier overflow.');
    }

    return normalized;
}

export function normalizeCurrency(value) {
    if (
        typeof value !== 'string' ||
        !/^[A-Z]{3}$/.test(value)
    ) {
        throw new BadRequestError('Invalid currency.');
    }

    return value;
}

export function normalizeMoney(value) {
    if (
        typeof value !== 'string' ||
        !/^(0|[1-9][0-9]{0,14})(\.[0-9]{1,4})?$/.test(value)
    ) {
        throw new BadRequestError(
            'Money must be a decimal string with at most four decimal places.',
        );
    }

    const [whole, fraction = ''] = value.split('.');

    return `${whole}.${fraction.padEnd(4, '0')}`;
}

export function moneyUnits(value) {
    return BigInt(
        normalizeMoney(value).replace('.', ''),
    );
}

export function assertPositiveMoney(value) {
    const normalized = normalizeMoney(value);

    if (moneyUnits(normalized) <= 0n) {
        throw new BadRequestError(
            'Amount must be greater than zero.',
        );
    }

    return normalized;
}

export function isOpenOffer(status) {
    return [
        OFFER_STATUS.PENDING,
        OFFER_STATUS.UNDER_REVIEW,
    ].includes(status);
}

export function assertOfferTransition(
    current,
    next,
    actorType,
) {
    const allowed = actorType === 'client'
        ? {
            pending: ['withdrawn'],
            under_review: ['withdrawn'],
        }
        : actorType === 'admin'
            ? {
                pending: ['under_review', 'rejected'],
                under_review: ['rejected'],
            }
            : {};

    if (!allowed[current]?.includes(next)) {
        throw new BadRequestError(
            'Invalid offer status transition.',
        );
    }

    return true;
}
