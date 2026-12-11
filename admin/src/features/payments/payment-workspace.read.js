import { requirePublicId } from './payment-api.contract.js';

export function paymentSessionScope(session, role) {
    if (
        !['customer', 'administrator'].includes(role) ||
        session?.isAuthenticated !== true ||
        session?.fullyAuthenticated !== true ||
        session?.previewActive !== false
    ) {
        return null;
    }

    try {
        const identity = session[role];

        return `${role}:${requirePublicId(identity?.publicId)}`;
    } catch {
        return null;
    }
}

export function moneyMinor(value) {
    // MySQL DECIMAL values are expected as strings.
    // Never round an unverified floating-point amount.
    if (
        typeof value !== 'string' ||
        !/^\d{1,16}(?:\.\d{1,4})?$/.test(value)
    ) {
        throw new Error('Invalid financial amount.');
    }

    const [whole, fraction = ''] = value.split('.');

    const preciseFraction = fraction.padEnd(4, '0');

    if (preciseFraction.slice(2) !== '00') {
        throw new Error('Amount exceeds currency minor-unit precision.');
    }

    const result =
        BigInt(whole) * 100n +
        BigInt(preciseFraction.slice(0, 2));

    if (result > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new Error('Financial amount exceeds supported range.');
    }

    return Number(result);
}

export function displayMoney(value) {
    if (!Number.isSafeInteger(value) || value < 0) {
        return 'Unavailable';
    }

    const amount = BigInt(value);

    const whole = new Intl.NumberFormat('en-KE').format(
        amount / 100n
    );

    const fraction = String(amount % 100n).padStart(2, '0');

    return `KES ${whole}.${fraction}`;
}

export function safeText(value, fallback = 'Unavailable') {
    return typeof value === 'string' &&
        value.trim().length > 0
        ? value
        : fallback;
}

export function requireKes(record) {
    if (record?.currency !== 'KES') {
        throw new Error('Unsupported financial currency.');
    }
}

export function normalizeInvoice(record) {
    requireKes(record);

    const totalMinor = moneyMinor(record.totalAmount);
    const paidMinor = moneyMinor(record.paidAmount);
    const outstandingMinor = moneyMinor(record.outstandingAmount);

    if (
        paidMinor > totalMinor ||
        outstandingMinor !== totalMinor - paidMinor
    ) {
        throw new Error('Inconsistent invoice balance.');
    }

    return {
        id: requirePublicId(record.publicId),
        reference: safeText(record.reference),
        status: safeText(record.status),
        totalMinor,
        paidMinor,
        outstandingMinor,
    };
}

export function normalizeFinancialPayment(record) {
    requireKes(record);

    return {
        id: requirePublicId(record.publicId),
        reference: safeText(record.reference),
        invoice: safeText(record.invoiceReference),
        method: safeText(record.methodName, record.methodCode || 'Unknown'),
        amountMinor: moneyMinor(record.amount),
        status: safeText(record.status),
        createdAt: safeText(record.createdAt),
    };
}

export function safeCount(value) {
    if (
        typeof value !== 'string' ||
        !/^\d+$/.test(value)
    ) {
        throw new Error('Invalid payment operations count.');
    }

    // Keep database counts exact without Number conversion.
    return BigInt(value).toString();
}

export function workspaceError(error) {
    const status =
        error?.status ??
        error?.response?.status;

    if (status === 401) {
        return 'Your session has expired. Please sign in again.';
    }

    if (status === 403) {
        return 'You do not have permission to access these financial records.';
    }

    return 'Financial information is currently unavailable. Please try again.';
}

export function normalizeMethods(response) {
    if (
        !response ||
        response.currency !== 'KES' ||
        !Array.isArray(response.methods)
    ) {
        throw new Error('Invalid payment method response.');
    }

    const supported = [
        ['mpesa', 'M-Pesa'],
        ['card', 'Debit or credit card'],
    ];

    return supported.map(([code, fallback]) => {
        const source = response.methods.find(
            item => item?.code === code
        );

        return {
            code,
            name: safeText(source?.name, fallback),

            available:
                response.available === true &&
                source?.available === true,
        };
    });
}

export function paymentPageTable(page, title) {
    const records = page.items.map(normalizeFinancialPayment);

    return {
        title,
        description:
            `Page ${page.pagination.page}; ` +
            `${records.length} of ${page.pagination.total} records.`,

        columns: [
            'Reference',
            'Invoice',
            'Method',
            'Amount',
            'Status',
        ],

        rows: records.map(record => [
            record.reference,
            record.invoice,
            record.method,
            displayMoney(record.amountMinor),
            record.status,
        ]),
    };
}

export async function loadAdminPaymentWorkspace(
    api,
    signal,
    page = 1,
) {
    const [readiness, operations, payments] =
        await Promise.all([
            api.getReadiness(signal),
            api.getOperations(signal),
            api.getPayments({ page, limit: 20 }, signal),
        ]);

    if (
        !readiness ||
        !Array.isArray(readiness.methods) ||
        !operations ||
        !Array.isArray(operations.intents) ||
        !Array.isArray(operations.inbox)
    ) {
        throw new Error('Invalid payment monitoring data.');
    }

    return {
        title: 'Payment operations',

        description:
            'Authenticated financial monitoring. ' +
            'Financial mutations and refunds remain disabled.',

        page,

        totalPages: Math.max(
            1,
            payments.pagination.totalPages,
        ),

        sections: [
            {
                title: 'Provider readiness',

                description:
                    `Reported environment: ${safeText(readiness.mode)}`,

                columns: [
                    'Method',
                    'Configuration',
                    'Availability',
                ],

                rows: readiness.methods.map(method => [
                    safeText(method.name),
                    method.configured === true
                        ? 'Configured'
                        : 'Not configured',
                    method.available === true
                        ? 'Available'
                        : 'Unavailable',
                ]),
            },
            {
                title: 'Integration capabilities',
                columns: ['Capability', 'Status'],

                rows: [
                    ['Persistence', readiness.persistenceConnected],
                    ['Settlement', readiness.settlementConnected],
                    ['Webhooks', readiness.webhookRoutesConnected],
                    ['Reconciliation', readiness.reconciliationConnected],
                    ['Refund processing', readiness.refundsConnected],
                ].map(([label, connected]) => [
                    label,
                    connected === true ? 'Connected' : 'Not verified',
                ]),
            },
            {
                title: 'Online payment intents',

                description:
                    'Aggregated online transaction monitoring, ' +
                    'separate from recorded financial payments.',

                columns: [
                    'Provider',
                    'Environment',
                    'Status',
                    'Count',
                ],

                rows: operations.intents.map(record => [
                    safeText(record.provider),
                    safeText(record.mode),
                    safeText(record.status),
                    safeCount(record.count),
                ]),
            },
            {
                title: 'Webhook processing',

                columns: [
                    'Provider',
                    'Category',
                    'Count',
                ],

                rows: operations.inbox.map(record => [
                    safeText(record.provider),
                    safeText(record.category),
                    safeCount(record.count),
                ]),
            },
            paymentPageTable(
                payments,
                'Recorded financial payments',
            ),
        ],
    };
}