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
    NotFoundError,
} from '../../errors/index.js';

import {
    calculateQuotation,
} from '../quotations/quotation.calculation.js';

import {
    assertAdmin,
    clientScope,
    resolveClient,
    auditFinance,
    invalid,
    toScaled,
} from './finance.shared.js';

import {
    listInvoices,
    findInvoice,
    lockInvoice,
    insertInvoice,
    insertInvoiceHistory,
    markInvoiceIssued,
} from './invoice.repository.js';

export async function getAdminInvoices(input, auth) {
    assertAdmin(auth, 'invoices', 'read');

    return listInvoices(input);
}

export async function getClientInvoices(input, auth) {
    return listInvoices({
        ...input,
        clientId: clientScope(auth),
    });
}

export async function getInvoiceDetails(publicId, auth) {
    let clientId = null;

    if (auth?.actorType === 'admin') {
        assertAdmin(auth, 'invoices', 'read');
    } else {
        clientId = clientScope(auth);
    }

    const invoice = await findInvoice(
        publicId,
        clientId,
    );

    if (!invoice) {
        throw new NotFoundError('Invoice not found.');
    }

    return invoice;
}

export async function createInvoice(input, auth) {
    assertAdmin(auth, 'invoices', 'create');

    const calculated = calculateQuotation(input.items);

    if (toScaled(calculated.totalAmount) <= 0n) {
        invalid('items');
    }

    return withTransaction(async (connection) => {
        const client = await resolveClient(
            input.clientPublicId,
            connection,
        );

        const publicId = await insertInvoice({
            input,
            client,
            calculated,
            administratorId: auth.actorId,
        }, connection);

        await auditFinance({
            auth,
            resource: 'invoices',
            publicId,
            executor: connection,
        });

        return findInvoice(
            publicId,
            null,
            connection,
        );
    });
}

export async function issueInvoice(
    publicId,
    input,
    auth,
) {
    assertAdmin(auth, 'invoices', 'approve');

    return withTransaction(async (connection) => {
        const invoice = await lockInvoice(
            publicId,
            connection,
        );

        if (!invoice) {
            throw new NotFoundError('Invoice not found.');
        }

        if (invoice.status !== 'draft') {
            invalid('status');
        }

        if (invoice.propertySaleId !== null) {
            invalid('propertySale');
        }

        const issueDate = input.issueDate ??
            new Date().toISOString().slice(0, 10);

        if (
            invoice.dueDate &&
            String(invoice.dueDate).slice(0, 10) < issueDate
        ) {
            invalid('issueDate');
        }

        const result = await markInvoiceIssued(
            invoice.id,
            issueDate,
            connection,
        );

        if (result.affectedRows !== 1) {
            invalid('status');
        }

        await insertInvoiceHistory({
            invoiceId: invoice.id,
            administratorId: auth.actorId,
            previousStatus: 'draft',
            newStatus: 'issued',
            reason: 'Invoice issued.',
        }, connection);

        await auditFinance({
            auth,
            resource: 'invoices',
            publicId,
            action: 'update',
            executor: connection,
        });

        await publishBusinessNotification({
            eventName: BUSINESS_NOTIFICATION_EVENTS.INVOICE_ISSUED,
            clientId: invoice.clientId,
            subjectPublicId: publicId,
        }, connection);

        return findInvoice(
            publicId,
            null,
            connection,
        );
    });
}