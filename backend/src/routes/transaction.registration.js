import {
    createAdminNotificationRouter,
    createClientNotificationRouter,
} from '../modules/notifications/notification.routes.js';

import {
    createAdminSalesRouter,
    createClientSalesRouter,
} from '../modules/property-sales/sale.mvp.routes.js';

import {
    createAdminInvoicesRouter,
    createClientInvoicesRouter,
} from '../modules/invoices/invoice.routes.js';

import {
    createAdminPaymentsRouter,
    createClientPaymentsRouter,
} from '../modules/payments/payment.routes.js';

import {
    createAdminDocumentsRouter,
    createClientDocumentsRouter,
} from '../modules/documents/document.routes.js';

export function createTransactionModuleRegistrations() {
    return {
        admin: [
            {
                name: 'property-sales',
                router: createAdminSalesRouter(),
            },
            {
                name: 'invoices',
                router: createAdminInvoicesRouter(),
            },
            {
                name: 'payments',
                router: createAdminPaymentsRouter(),
            },
            {
                name: 'documents',
                router: createAdminDocumentsRouter(),
            },
            {
                name: 'notifications',
                router: createAdminNotificationRouter(),
            },
        ],

        client: [
            {
                name: 'property-sales',
                router: createClientSalesRouter(),
            },
            {
                name: 'invoices',
                router: createClientInvoicesRouter(),
            },
            {
                name: 'payments',
                router: createClientPaymentsRouter(),
            },
            {
                name: 'documents',
                router: createClientDocumentsRouter(),
            },
            {
                name: 'notifications',
                router: createClientNotificationRouter(),
            },
        ],

        public: [],
        webhooks: [],
    };
}