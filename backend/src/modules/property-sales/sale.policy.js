import { createHash } from 'node:crypto';

import {
    BadRequestError,
} from '../../errors/validation.error.js';

import {
    normalizeDatabaseId,
    assertPositiveMoney,
    moneyUnits,
} from './commercial.policy.js';

export const SALE_STATUS = Object.freeze({
    PENDING: 'pending',
    COMPLETED: 'completed',
    CANCELLED: 'cancelled',
});

export const SALE_LIMITS = Object.freeze({
    maximumInstallments: 120,
});

function assertObject(input, allowed) {
    if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input) ||
        Object.keys(input).some(
            (key) => !allowed.includes(key),
        )
    ) {
        throw new BadRequestError(
            'Invalid sale request.',
        );
    }
}

function validateDate(value) {
    if (
        typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)
    ) {
        throw new BadRequestError(
            'Invalid installment due date.',
        );
    }

    const date = new Date(
        `${value}T00:00:00.000Z`,
    );

    if (
        Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0, 10) !== value ||
        value < '1000-01-01' ||
        value > '9999-12-31'
    ) {
        throw new BadRequestError(
            'Invalid installment calendar date.',
        );
    }

    return value;
}

export function validateSaleConversion(input) {
    assertObject(input, [
        'reservationRowVersion',
        'installments',
        'proofToken',
    ]);

    if (
        !Array.isArray(input.installments) ||
        input.installments.length === 0 ||
        input.installments.length >
            SALE_LIMITS.maximumInstallments
    ) {
        throw new BadRequestError(
            'Invalid installment schedule.',
        );
    }

    if (
        typeof input.proofToken !== 'string' ||
        !/^[A-Za-z0-9_-]{43}$/.test(input.proofToken)
    ) {
        throw new BadRequestError(
            'Sale conversion authorization proof required.',
        );
    }

    let previousDate = null;

    const installments = input.installments.map(
        (entry, index) => {
            assertObject(entry, [
                'amount',
                'dueDate',
            ]);

            const dueDate =
                validateDate(entry.dueDate);

            if (
                previousDate !== null &&
                dueDate <= previousDate
            ) {
                throw new BadRequestError(
                    'Installment dates must increase.',
                );
            }

            previousDate = dueDate;

            return Object.freeze({
                installmentNumber: index + 1,
                amount: assertPositiveMoney(entry.amount),
                dueDate,
            });
        },
    );

    return Object.freeze({
        reservationRowVersion:
            normalizeDatabaseId(
                input.reservationRowVersion,
            ),

        installments: Object.freeze(installments),
        proofToken: input.proofToken,
    });
}

export function assertInstallmentTotal(
    installments,
    agreedAmount,
) {
    const total = installments.reduce(
        (sum, installment) =>
            sum + moneyUnits(installment.amount),
        0n,
    );

    if (total !== moneyUnits(agreedAmount)) {
        throw new BadRequestError(
            'Installments must equal the agreed sale amount.',
        );
    }

    return true;
}

export function assertConvertibleReservation(
    reservation,
    terms,
    rowVersion,
) {
    if (
        !reservation ||
        !terms ||
        reservation.status !== 'confirmed' ||
        reservation.released_at !== null ||
        Number(reservation.is_expired) !== 0 ||
        String(reservation.row_version) !== rowVersion ||
        String(terms.reservation_id) !==
            String(reservation.id) ||
        String(terms.offer_id) !==
            String(reservation.offer_id) ||
        terms.currency !== reservation.currency ||
        moneyUnits(terms.required_deposit) !==
            moneyUnits(reservation.deposit_amount)
    ) {
        throw new BadRequestError(
            'Reservation is not eligible for sale conversion.',
        );
    }

    return true;
}

export function assertSaleInventory(
    property,
    reservation,
    unit,
) {
    if (
        !property ||
        property.archived_at !== null ||
        property.listing_type !== 'sale' ||
        String(property.id) !==
            String(reservation.property_id) ||
        property.currency !== reservation.currency
    ) {
        throw new BadRequestError(
            'Property is not eligible for sale.',
        );
    }

    if (reservation.property_unit_id === null) {
        if (
            unit !== null ||
            property.status !== 'reserved'
        ) {
            throw new BadRequestError(
                'Property reservation state mismatch.',
            );
        }
    } else if (
        !unit ||
        String(unit.id) !==
            String(reservation.property_unit_id) ||
        unit.status !== 'reserved' ||
        unit.currency !== reservation.currency ||
        property.status !== 'available'
    ) {
        throw new BadRequestError(
            'Unit reservation state mismatch.',
        );
    }

    return true;
}


export function hashSaleInstallmentPlan(installments) {
    if (
        !Array.isArray(installments) ||
        installments.length === 0 ||
        installments.length > SALE_LIMITS.maximumInstallments
    ) {
        throw new BadRequestError(
            'Invalid installment plan.',
        );
    }

    let previousDate = null;

    const canonical = installments.map((item, index) => {
        if (
            !item ||
            item.installmentNumber !== index + 1
        ) {
            throw new BadRequestError(
                'Invalid installment sequence.',
            );
        }

        const dueDate = validateDate(item.dueDate);
        const amount = assertPositiveMoney(item.amount);

        if (
            previousDate !== null &&
            dueDate <= previousDate
        ) {
            throw new BadRequestError(
                'Invalid installment date sequence.',
            );
        }

        previousDate = dueDate;

        return [
            index + 1,
            amount,
            dueDate,
        ];
    });

    return createHash('sha256')
        .update(
            'eccomiimos:sale-installment-plan:v1:',
            'utf8',
        )
        .update(JSON.stringify(canonical), 'utf8')
        .digest('hex');
}
