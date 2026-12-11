export const previewInvoices = Object.freeze([
    {
        id: 'preview-invoice-1',
        reference: 'INV-DEMO-001',
        title: 'Construction services',
        totalMinor: 15000000,
        paidMinor: 5000000,
        outstandingMinor: 10000000,
        dueDate: 'Illustrative invoice',
    },
    {
        id: 'preview-invoice-2',
        reference: 'INV-DEMO-002',
        title: 'Architectural consultation',
        totalMinor: 5000000,
        paidMinor: 0,
        outstandingMinor: 5000000,
        dueDate: 'Illustrative invoice',
    },
]);

export const previewMethods = Object.freeze([
    {
        code: 'mpesa',
        name: 'M-Pesa',
        description: 'Pay using mobile money.',
        available: false,
    },
    {
        code: 'card',
        name: 'Debit or credit card',
        description: 'Continue to secure hosted checkout.',
        available: false,
    },
]);

export const previewHistory = Object.freeze([
    {
        id: 'preview-payment-1',
        reference: 'PAY-DEMO-001',
        invoice: 'INV-DEMO-001',
        amountMinor: 5000000,
        method: 'M-Pesa',
        status: 'completed',
        date: 'Illustrative transaction',
    },
]);