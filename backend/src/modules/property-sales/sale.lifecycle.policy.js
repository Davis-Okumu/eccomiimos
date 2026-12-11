import { z } from 'zod';

import {
    BadRequestError,
} from '../../errors/validation.error.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
    moneyUnits,
} from './commercial.policy.js';

export const SALE_FINALIZATION_OPERATIONS =
    Object.freeze({
        COMPLETE: 'complete',
        CANCEL: 'cancel',
    });

const finalizationSchema = z.object({
    requestId: z.string().uuid(),

    proofToken: z.string().regex(
        /^[A-Za-z0-9_-]{43}$/,
    ),

    saleRowVersion: z.string().regex(
        /^[1-9][0-9]{0,19}$/,
    ),

    reasonCode: z.enum([
        'sale_fully_settled',
        'customer_cancellation',
        'mutual_cancellation',
        'administrative_correction',
        'contract_termination',
    ]),
}).strict();

export function validateSaleFinalization(
    operation,
    input,
) {
    const parsed = finalizationSchema.safeParse(input);

    if (!parsed.success) {
        throw new BadRequestError(
            'Invalid sale finalization request.',
        );
    }

    if (
        !Object.values(
            SALE_FINALIZATION_OPERATIONS,
        ).includes(operation)
    ) {
        throw new BadRequestError(
            'Invalid finalization operation.',
        );
    }

    const completing = operation === 'complete';

    if (
        completing !==
        (
            parsed.data.reasonCode ===
                'sale_fully_settled'
        )
    ) {
        throw new BadRequestError(
            'Reason does not match sale operation.',
        );
    }

    return Object.freeze({
        operation,

        requestId: normalizePublicId(
            parsed.data.requestId,
        ),

        saleRowVersion: normalizeDatabaseId(
            parsed.data.saleRowVersion,
        ),

        reasonCode: parsed.data.reasonCode,

        proofToken: parsed.data.proofToken,

        finalStatus:
            completing ? 'completed' : 'cancelled',
    });
}

export function sameDatabaseId(left, right) {
    if (left == null || right == null) {
        return left == null && right == null;
    }

    return normalizeDatabaseId(left) ===
        normalizeDatabaseId(right);
}

export function assertFinalizableSale(
    sale,
    property,
    input,
) {
    if (
        !sale ||
        !property ||
        sale.status !== 'pending' ||
        sale.transaction_type !== 'sale' ||
        sale.completed_at !== null ||
        sale.cancelled_at !== null ||
        sale.reservation_id == null ||
        !sameDatabaseId(
            sale.property_id,
            property.id,
        ) ||
        !sameDatabaseId(
            sale.row_version,
            input.saleRowVersion,
        ) ||
        moneyUnits(sale.total_amount) <= 0n ||
        property.archived_at !== null ||
        sale.currency !== property.currency
    ) {
        throw new BadRequestError(
            'Sale cannot be finalized.',
        );
    }

    if (
        sale.property_unit_id == null &&
        property.status !== 'reserved'
    ) {
        throw new BadRequestError(
            'Property reservation is unavailable.',
        );
    }

    if (
        sale.property_unit_id != null &&
        property.status !== 'available'
    ) {
        throw new BadRequestError(
            'Parent property is unavailable.',
        );
    }

    return true;
}

export function assertFinalizationInventory(
    sale,
    reservation,
    unit,
) {
    if (
        !reservation ||
        !sameDatabaseId(
            reservation.id,
            sale.reservation_id,
        ) ||
        !sameDatabaseId(
            reservation.property_id,
            sale.property_id,
        ) ||
        !sameDatabaseId(
            reservation.property_unit_id,
            sale.property_unit_id,
        ) ||
        !sameDatabaseId(
            reservation.client_id,
            sale.client_id,
        ) ||
        reservation.currency !== sale.currency ||
        reservation.status !== 'converted'
    ) {
        throw new BadRequestError(
            'Sale reservation requires reconciliation.',
        );
    }

    if (sale.property_unit_id != null) {
        if (
            !unit ||
            !sameDatabaseId(
                unit.id,
                sale.property_unit_id,
            ) ||
            !sameDatabaseId(
                unit.property_id,
                sale.property_id,
            ) ||
            unit.status !== 'reserved' ||
            Number(unit.is_available) !== 0 ||
            unit.currency !== sale.currency
        ) {
            throw new BadRequestError(
                'Unit reservation requires reconciliation.',
            );
        }
    } else if (unit !== null) {
        throw new Error(
            'Unexpected unit ownership context.',
        );
    }

    return true;
}

export function assertFullySettledSale(
    sale,
    summary,
) {
    if (
        summary.fullyPaid !== true ||
        moneyUnits(summary.totalAmount) !==
            moneyUnits(sale.total_amount) ||
        moneyUnits(summary.paidAmount) !==
            moneyUnits(sale.total_amount) ||
        moneyUnits(summary.outstandingAmount) !== 0n ||
        summary.installmentCount !==
            summary.settledCount ||
        summary.currency !== sale.currency
    ) {
        throw new BadRequestError(
            'Sale must be fully settled before completion.',
        );
    }

    return true;
}

export function assertFinalizationReplay(
    record,
    sale,
    input,
    administratorId,
) {
    if (
        !record ||
        record.public_id !== input.requestId ||
        !sameDatabaseId(record.sale_id, sale.id) ||
        !sameDatabaseId(
            record.administrator_id,
            administratorId,
        ) ||
        record.operation !== input.operation ||
        record.reason_code !== input.reasonCode ||
        record.final_status !== input.finalStatus ||
        sale.status !== input.finalStatus ||
        !sameDatabaseId(
            record.previous_row_version,
            input.saleRowVersion,
        ) ||
        !sameDatabaseId(
            record.final_row_version,
            sale.row_version,
        ) ||
        record.currency !== sale.currency ||
        moneyUnits(record.sale_amount) !==
            moneyUnits(sale.total_amount)
    ) {
        throw new BadRequestError(
            'Finalization request conflicts with existing history.',
        );
    }

    return true;
}
