import { quotationTotals } from '../crm/crm.utils.js';

export const cents = value =>
    Math.round((Number(value) || 0) * 100);

export const money = value =>
    new Intl.NumberFormat('en-KE', {
        style: 'currency',
        currency: 'KES',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(value);

export function invoiceTotal(invoice) {
    return quotationTotals(invoice).total;
}

export function completedRefunds(paymentId, records) {
    return records.refunds
        .filter(item =>
            item.paymentId === paymentId &&
            item.status === 'completed',
        )
        .reduce((total, item) => total + cents(item.amount), 0) / 100;
}

export function reservedRefunds(paymentId, records, excludedId) {
    return records.refunds
        .filter(item =>
            item.id !== excludedId &&
            item.paymentId === paymentId &&
            ['requested', 'approved', 'completed'].includes(item.status),
        )
        .reduce((total, item) => total + cents(item.amount), 0) / 100;
}

export function invoiceBalance(invoice, records, excludedPaymentId) {
    const total = cents(invoiceTotal(invoice));

    const confirmed = records.payments.filter(item =>
        item.invoiceId === invoice.id &&
        item.id !== excludedPaymentId &&
        item.status === 'confirmed',
    );

    const received = confirmed.reduce(
        (sum, item) => sum + cents(item.amount),
        0,
    );

    const refunded = confirmed.reduce(
        (sum, item) =>
            sum + cents(completedRefunds(item.id, records)),
        0,
    );

    const net = received - refunded;
    const balance = Math.max(0, total - net);

    return {
        total: total / 100,
        received: received / 100,
        refunded: refunded / 100,
        net: net / 100,
        balance: balance / 100,
    };
}

export function invoicePaymentStatus(invoice, records) {
    if (invoice.status !== 'issued') return invoice.status;

    const balance = invoiceBalance(invoice, records);

    if (balance.balance === 0) return 'paid';
    if (balance.net > 0) return 'partially-paid';

    const today = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Africa/Nairobi',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(new Date());

    const parts = Object.fromEntries(
        today.map(item => [item.type, item.value]),
    );

    const date = `${parts.year}-${parts.month}-${parts.day}`;

    return invoice.dueDate < date ? 'overdue' : 'unpaid';
}

export function financialSummary(records) {
    const invoices = records.invoices.filter(
        item => item.status === 'issued',
    );

    const totals = invoices.reduce((result, invoice) => {
        const value = invoiceBalance(invoice, records);

        return {
            invoiced: result.invoiced + cents(value.total),
            received: result.received + cents(value.received),
            refunded: result.refunded + cents(value.refunded),
            outstanding: result.outstanding + cents(value.balance),
        };
    }, {
        invoiced: 0,
        received: 0,
        refunded: 0,
        outstanding: 0,
    });

    return {
        invoiced: totals.invoiced / 100,
        received: totals.received / 100,
        refunded: totals.refunded / 100,
        outstanding: totals.outstanding / 100,
        netReceived: (totals.received - totals.refunded) / 100,
    };
}