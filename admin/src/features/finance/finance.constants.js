export const financePaths = Object.freeze({
    '/sales': 'sales',
    '/invoices': 'invoices',
    '/payments': 'payments',
    '/refunds': 'refunds',
    '/documents': 'documents',
});

export const financeModules = {
    sales: {
        title: 'Property sales',
        singular: 'Sale',
        description: 'Manage illustrative property transactions and agreements.',
        statuses: [
            'draft', 'reserved', 'contracted',
            'completed', 'cancelled',
        ],
        fields: [
            { name: 'title', label: 'Transaction title', required: true },
            { name: 'customerId', label: 'Customer', type: 'customer', required: true },
            { name: 'propertyId', label: 'Property', type: 'property', required: true },
            { name: 'amount', label: 'Agreed sale value (KES)', type: 'number', required: true },
            { name: 'date', label: 'Agreement date', type: 'date', required: true },
            { name: 'notes', label: 'Internal notes', type: 'textarea' },
        ],
    },
    invoices: {
        title: 'Invoices',
        singular: 'Invoice',
        description: 'Prepare invoices and review outstanding balances.',
        statuses: ['draft', 'issued', 'cancelled'],
        fields: [
            { name: 'title', label: 'Invoice title', required: true },
            { name: 'customerId', label: 'Customer', type: 'customer', required: true },
            { name: 'saleId', label: 'Related sale', type: 'sale' },
            { name: 'quotationId', label: 'Related quotation', type: 'quotation' },
            { name: 'issueDate', label: 'Issue date', type: 'date', required: true },
            { name: 'dueDate', label: 'Payment due date', type: 'date', required: true },
            { name: 'notes', label: 'Invoice notes', type: 'textarea' },
        ],
    },
    payments: {
        title: 'Payments',
        singular: 'Payment',
        description: 'Review simulated payment allocations and receipts.',
        statuses: ['pending', 'confirmed', 'failed', 'cancelled'],
        fields: [
            { name: 'title', label: 'Payment description', required: true },
            { name: 'invoiceId', label: 'Invoice', type: 'invoice', required: true },
            { name: 'amount', label: 'Amount (KES)', type: 'number', required: true },
            { name: 'method', label: 'Payment method', options: [
                'Bank transfer', 'M-Pesa', 'Card', 'Cash', 'Other',
            ], required: true },
            { name: 'transactionReference', label: 'Illustrative transaction reference' },
            { name: 'date', label: 'Payment date', type: 'date', required: true },
            { name: 'notes', label: 'Internal notes', type: 'textarea' },
        ],
    },
    refunds: {
        title: 'Refunds',
        singular: 'Refund',
        description: 'Manage simulated refund records and reconciliation.',
        statuses: ['requested', 'approved', 'completed', 'rejected', 'cancelled'],
        fields: [
            { name: 'title', label: 'Refund description', required: true },
            { name: 'paymentId', label: 'Original payment', type: 'payment', required: true },
            { name: 'amount', label: 'Refund amount (KES)', type: 'number', required: true },
            { name: 'date', label: 'Refund record date', type: 'date', required: true },
            { name: 'reason', label: 'Refund reason', type: 'textarea', required: true },
            { name: 'notes', label: 'Internal notes', type: 'textarea' },
        ],
    },
    documents: {
        title: 'Business documents',
        singular: 'Document',
        description: 'Organize illustrative commercial document metadata.',
        statuses: ['draft', 'available', 'archived'],
        fields: [
            { name: 'title', label: 'Document title', required: true },
            { name: 'category', label: 'Document category', options: [
                'Sale agreement', 'Invoice', 'Receipt',
                'Quotation', 'Property documentation',
                'Construction contract', 'Other',
            ], required: true },
            { name: 'customerId', label: 'Related customer', type: 'customer' },
            { name: 'saleId', label: 'Related sale', type: 'sale' },
            { name: 'invoiceId', label: 'Related invoice', type: 'invoice' },
            { name: 'documentReference', label: 'Document reference' },
            { name: 'date', label: 'Document date', type: 'date' },
            { name: 'notes', label: 'Description and internal notes', type: 'textarea' },
        ],
    },
};