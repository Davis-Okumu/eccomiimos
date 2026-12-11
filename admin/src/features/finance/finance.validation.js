import { financeModules } from './finance.constants.js';

import {
    cents,
    invoiceBalance,
    invoiceTotal,
    reservedRefunds,
} from './finance.utils.js';

const transitions = {
    sales: {
        draft: ['reserved', 'cancelled'],
        reserved: ['contracted', 'cancelled'],
        contracted: ['completed', 'cancelled'],
        completed: [],
        cancelled: [],
    },
    invoices: {
        draft: ['issued', 'cancelled'],
        issued: ['cancelled'],
        cancelled: [],
    },
    payments: {
        pending: ['confirmed', 'failed', 'cancelled'],
        confirmed: [],
        failed: [],
        cancelled: [],
    },
    refunds: {
        requested: ['approved', 'rejected', 'cancelled'],
        approved: ['completed', 'cancelled'],
        completed: [],
        rejected: [],
        cancelled: [],
    },
    documents: {
        draft: ['available', 'archived'],
        available: ['archived'],
        archived: [],
    },
};

export function availableStatuses(type, record) {
    if (!record) {
        return [financeModules[type].statuses[0]];
    }

    return [
        record.status,
        ...(transitions[type][record.status] || []),
    ];
}

export function isFinanciallyLocked(type, record) {
    return (
        (type === 'sales' &&
            ['completed', 'cancelled'].includes(record.status)) ||
        (type === 'invoices' && record.status === 'cancelled') ||
        (type === 'payments' && record.status !== 'pending') ||
        (type === 'refunds' &&
            ['completed', 'rejected', 'cancelled'].includes(record.status)) ||
        (type === 'documents' && record.status === 'archived')
    );
}

export function validateFinanceRecord(
    type, record, records, customers, properties, quotations,
) {
    const config = financeModules[type];

    if (!config) return 'Unknown financial module.';

    const existing = records[type].find(
        item => item.id === record.id,
    );

    if (existing && isFinanciallyLocked(type, existing)) {
        return 'This record is closed and cannot be modified.';
    }

    if (!availableStatuses(type, existing).includes(record.status)) {
        return 'This status transition is not permitted.';
    }

    for (const field of config.fields) {
        const value = record[field.name];

        if (field.required && !String(value ?? '').trim()) {
            return `${field.label} is required.`;
        }

        if (
            field.options && value &&
            !field.options.includes(value)
        ) {
            return `${field.label} is invalid.`;
        }

        if (
            field.type === 'number' &&
            (!Number.isFinite(Number(value)) ||
                Number(value) <= 0 ||
                Number(value) > 100000000000)
        ) {
            return `${field.label} must be a valid positive amount.`;
        }
    }

    if (
        record.customerId &&
        !customers.some(item => item.id === record.customerId)
    ) return 'The selected customer no longer exists.';

    if (
        record.propertyId &&
        !properties.some(item => item.id === record.propertyId)
    ) return 'The selected property no longer exists.';

    if (type === 'sales') {
        const duplicate = records.sales.some(item =>
            item.id !== record.id &&
            item.propertyId === record.propertyId &&
            ['reserved', 'contracted', 'completed'].includes(item.status),
        );

        if (
            duplicate &&
            ['reserved', 'contracted', 'completed'].includes(record.status)
        ) {
            return 'This property already has an active or completed sale.';
        }

        const linked = records.invoices.filter(
            item => item.saleId === record.id &&
                item.status !== 'cancelled',
        );

        if (linked.length && existing) {
            if (
                record.customerId !== existing.customerId ||
                record.propertyId !== existing.propertyId ||
                cents(record.amount) !== cents(existing.amount)
            ) {
                return 'A sale with linked invoices cannot change its commercial details.';
            }

            if (record.status === 'cancelled') {
                return 'Cancel eligible linked invoices before cancelling this sale.';
            }
        }
    }

    if (type === 'invoices') {
        if (record.dueDate < record.issueDate) {
            return 'Due date cannot precede the issue date.';
        }

        if (!record.items?.length || record.items.length > 100) {
            return 'Provide between 1 and 100 invoice items.';
        }

        for (const item of record.items) {
            if (
                !item.description?.trim() ||
                !Number.isFinite(Number(item.quantity)) ||
                Number(item.quantity) <= 0 ||
                Number(item.quantity) > 1000000 ||
                !Number.isFinite(Number(item.unitPrice)) ||
                Number(item.unitPrice) < 0 ||
                Number(item.unitPrice) > 1000000000
            ) {
                return 'Each invoice item requires valid pricing and a description.';
            }
        }

        for (const rate of [record.discountRate, record.taxRate]) {
            if (
                !Number.isFinite(Number(rate)) ||
                Number(rate) < 0 ||
                Number(rate) > 100
            ) return 'Discount and tax must be between 0 and 100 percent.';
        }

        if (
            invoiceTotal(record) <= 0 ||
            invoiceTotal(record) > 100000000000
        ) return 'Invoice total is outside the supported range.';

        if (record.saleId) {
            const sale = records.sales.find(
                item => item.id === record.saleId,
            );

            if (
                !sale ||
                sale.status === 'cancelled' ||
                sale.customerId !== record.customerId
            ) return 'Select a valid sale belonging to this customer.';
        }

        if (record.quotationId) {
            const quotation = quotations.find(
                item => item.id === record.quotationId,
            );

            if (
                !quotation ||
                quotation.status !== 'accepted' ||
                quotation.customerId !== record.customerId
            ) return 'Select an accepted quotation for this customer.';
        }

        if (existing?.status === 'issued') {
            const immutable = [
                'customerId', 'saleId', 'quotationId',
                'issueDate', 'dueDate', 'items',
                'discountRate', 'taxRate',
            ];

            if (immutable.some(key =>
                JSON.stringify(existing[key]) !==
                JSON.stringify(record[key]),
            )) {
                return 'Issued invoice financial details are immutable.';
            }

            if (
                record.status === 'cancelled' &&
                records.payments.some(item =>
                    item.invoiceId === record.id &&
                    ['pending', 'confirmed'].includes(item.status),
                )
            ) {
                return 'An invoice with pending or confirmed payments cannot be cancelled.';
            }
        }
    }

    if (type === 'payments') {
        const invoice = records.invoices.find(
            item => item.id === record.invoiceId,
        );

        if (!invoice || invoice.status !== 'issued') {
            return 'Payments require an issued invoice.';
        }

        if (
            record.status === 'confirmed' &&
            !record.transactionReference?.trim()
        ) {
            return 'A simulated transaction reference is required.';
        }

        const duplicate = records.payments.some(item =>
            item.id !== record.id &&
            item.status === 'confirmed' &&
            record.transactionReference?.trim() &&
            item.transactionReference?.trim().toLowerCase() ===
                record.transactionReference.trim().toLowerCase(),
        );

        if (duplicate && record.status === 'confirmed') {
            return 'This transaction reference has already been recorded.';
        }

        if (
            ['pending', 'confirmed'].includes(record.status) &&
            cents(record.amount) >
                cents(invoiceBalance(invoice, records, record.id).balance)
        ) {
            return 'Payment amount exceeds the outstanding invoice balance.';
        }
    }

    if (type === 'refunds') {
        const payment = records.payments.find(
            item => item.id === record.paymentId,
        );

        if (!payment || payment.status !== 'confirmed') {
            return 'Refunds require a confirmed payment.';
        }

        if (
            existing?.status === 'approved' &&
            (
                record.paymentId !== existing.paymentId ||
                cents(record.amount) !== cents(existing.amount)
            )
        ) return 'Approved refund details cannot be changed.';

        const remaining =
            cents(payment.amount) -
            cents(reservedRefunds(payment.id, records, record.id));

        if (
            ['requested', 'approved', 'completed'].includes(record.status) &&
            cents(record.amount) > remaining
        ) {
            return 'Refund exceeds the remaining refundable payment amount.';
        }
    }

    if (type === 'documents') {
        const sale = record.saleId
            ? records.sales.find(item => item.id === record.saleId)
            : null;

        const invoice = record.invoiceId
            ? records.invoices.find(item => item.id === record.invoiceId)
            : null;

        if (record.saleId && !sale) return 'Related sale is unavailable.';
        if (record.invoiceId && !invoice) return 'Related invoice is unavailable.';

        if (
            record.customerId &&
            (
                (sale && sale.customerId !== record.customerId) ||
                (invoice && invoice.customerId !== record.customerId)
            )
        ) return 'Document relationships belong to different customers.';

        if (
            sale && invoice &&
            invoice.saleId !== sale.id
        ) return 'The selected invoice does not belong to this sale.';
    }

    return '';
}