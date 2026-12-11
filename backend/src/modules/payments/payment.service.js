import {
    publishBusinessNotification,
} from '../notifications/business-notification.service.js';

import {
    BUSINESS_NOTIFICATION_EVENTS,
} from '../notifications/business-notification.policy.js';

import {
    withTransaction,
} from '../../database/index.js';

import {
    assertManualPaymentCapacity,
} from './online-payment-reservation.guard.js';

import {
    NotFoundError,
} from '../../errors/index.js';

import {
    assertAdmin,
    clientScope,
    auditFinance,
    invalid,
    toScaled,
    formatAmount,
} from '../invoices/finance.shared.js';

import {
    lockInvoice,
    updateInvoiceBalance,
    insertInvoiceHistory,
} from '../invoices/invoice.repository.js';

import {
    listPaymentMethods,
    lockPaymentMethod,
    setPaymentMethodStatus,
    listPayments,
    findPayment,
    findReceipt,
    findDuplicateReference,
    insertRecordedPayment,
    insertReceipt,
} from './payment.repository.js';

function readScope(auth) {
    if (auth?.actorType === 'admin') {
        assertAdmin(auth, 'payments', 'read');

        return null;
    }

    return clientScope(auth);
}

export async function getPayments(input, auth) {
    return listPayments({
        ...input,
        clientId: readScope(auth),
    });
}

export async function getPaymentDetails(publicId, auth) {
    const payment = await findPayment(
        publicId,
        readScope(auth),
    );

    if (!payment) {
        throw new NotFoundError('Payment not found.');
    }

    return payment;
}

export async function getPaymentReceipt(publicId, auth) {
    const receipt = await findReceipt(
        publicId,
        readScope(auth),
    );

    if (!receipt) {
        throw new NotFoundError('Receipt not found.');
    }

    return receipt;
}

export async function getPaymentMethods(auth) {
    assertAdmin(auth, 'payments', 'read');

    return listPaymentMethods();
}

export async function changePaymentMethodStatus(
    code,
    active,
    auth,
) {
    assertAdmin(auth, 'payments', 'update');

    return withTransaction(async (connection) => {
        const method = await lockPaymentMethod(
            code,
            connection,
        );

        if (!method) {
            throw new NotFoundError(
                'Payment method not found.',
            );
        }

        await setPaymentMethodStatus(
            method.id,
            active,
            connection,
        );

        await auditFinance({
            auth,
            resource: 'payments',
            publicId: method.publicId,
            action: 'update',
            executor: connection,
        });

        return {
            publicId: method.publicId,
            code: method.code,
            isActive: active,
        };
    });
}

export async function recordPayment(input, auth) {
    assertAdmin(auth, 'payments', 'create');
    assertAdmin(auth, 'payments', 'approve');

    const amount = toScaled(input.amount);

    if (amount <= 0n) {
        invalid('amount');
    }

    let paidAt = null;

    if (input.paidAt) {
        const parsedDate = new Date(input.paidAt);

        if (
            !Number.isFinite(parsedDate.getTime()) ||
            parsedDate.getTime() > Date.now()
        ) {
            invalid('paidAt');
        }

        paidAt = parsedDate.toISOString()
            .slice(0, 23)
            .replace('T', ' ');
    }

    return withTransaction(async (connection) => {
        const invoice = await lockInvoice(
            input.invoicePublicId,
            connection,
        );

        if (!invoice) {
            throw new NotFoundError('Invoice not found.');
        }

        if (![
            'issued',
            'partially_paid',
            'overdue',
        ].includes(invoice.status)) {
            invalid('invoiceStatus');
        }

        // Commercial settlement remains outside this MVP.
        if (invoice.propertySaleId !== null) {
            invalid('propertySale');
        }

        const total = toScaled(invoice.totalAmount);
        const alreadyPaid = toScaled(invoice.paidAmount);

        if (
            alreadyPaid > total ||
            amount > total - alreadyPaid
        ) {
            invalid('amount');
        }

        await assertManualPaymentCapacity({
            invoice,
            amount: formatAmount(amount),
            executor: connection,
        });

        const method = await lockPaymentMethod(
            input.methodCode,
            connection,
        );

        if (!method || Number(method.isActive) !== 1) {
            invalid('methodCode');
        }

        const duplicate = await findDuplicateReference(
            method.id,
            input.externalReference,
            connection,
        );

        if (duplicate) {
            invalid('externalReference');
        }

        const payment = await insertRecordedPayment({
            invoice,
            method,
            amount: formatAmount(amount),
            externalReference: input.externalReference,
            paidAt,
            administratorId: auth.actorId,
        }, connection);

        const newPaidAmount = alreadyPaid + amount;
        const outstanding = total - newPaidAmount;

        const status = outstanding === 0n
            ? 'paid'
            : 'partially_paid';

        await updateInvoiceBalance({
            invoiceId: invoice.id,
            paidAmount: formatAmount(newPaidAmount),
            status,
        }, connection);

        if (invoice.status !== status) {
            await insertInvoiceHistory({
                invoiceId: invoice.id,
                administratorId: auth.actorId,
                previousStatus: invoice.status,
                newStatus: status,
                reason: 'External payment recorded.',
            }, connection);
        }

        const receipt = await insertReceipt({
            payment,
            invoice,
            method,
            amount: formatAmount(amount),
            outstandingAmount: formatAmount(outstanding),
        }, connection);

        await auditFinance({
            auth,
            resource: 'payments',
            publicId: payment.publicId,
            executor: connection,
        });

        await auditFinance({
            auth,
            resource: 'invoices',
            publicId: invoice.publicId,
            action: 'update',
            executor: connection,
        });

        await publishBusinessNotification({
            eventName: BUSINESS_NOTIFICATION_EVENTS.PAYMENT_RECORDED,
            clientId: invoice.clientId,
            subjectPublicId: payment.publicId,
        }, connection);

        return {
            payment: await findPayment(
                payment.publicId,
                null,
                connection,
            ),
            receipt,
            invoice: {
                publicId: invoice.publicId,
                status,
                paidAmount: formatAmount(newPaidAmount),
                outstandingAmount: formatAmount(outstanding),
            },
        };
    });
}