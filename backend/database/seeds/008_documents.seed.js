import {
    seedNamedRows,
} from '../seed.helpers.js';

export async function up(connection) {
    await seedNamedRows(
        connection,
        'document_categories',
        [
            'Property Ownership',
            'Title Documents',
            'Sale Agreements',
            'Lease Agreements',
            'Construction Contracts',
            'Architectural Drawings',
            'Engineering Drawings',
            'Bills of Quantities',
            'Permits and Approvals',
            'Inspection Reports',
            'Progress Reports',
            'Invoices',
            'Payment Receipts',
            'Supplier Documents',
            'Contractor Credentials',
            'Handover Documents',
            'Warranty Documents',
            'Other Documents',
        ],
    );
}
