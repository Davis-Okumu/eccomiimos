import { useState } from 'react';

import { appConfig } from '../../config/app.config.js';
import { useCrmPreview } from '../../hooks/useCrmPreview.js';
import { usePropertyPreview } from '../../hooks/usePropertyPreview.js';

import { FinancePreviewContext } from './FinancePreviewContext.js';
import { validateFinanceRecord } from './finance.validation.js';

function initialRecords(customers, properties) {
    const customer = customers[0];
    const property = properties[0];

    if (!customer) {
        return {
            sales: [], invoices: [], payments: [],
            refunds: [], documents: [],
        };
    }

    return {
        sales: property ? [{
            id: 'preview-sale-1',
            reference: 'PREVIEW-S-001',
            title: 'Illustrative property transaction',
            customerId: customer.id,
            propertyId: property.id,
            amount: 8500000,
            date: '2026-12-05',
            status: 'draft',
            notes: 'Not an actual property agreement.',
        }] : [],
        invoices: [{
            id: 'preview-invoice-1',
            reference: 'PREVIEW-I-001',
            title: 'Illustrative consultation invoice',
            customerId: customer.id,
            saleId: '',
            quotationId: '',
            issueDate: '2026-12-05',
            dueDate: '2027-01-05',
            status: 'issued',
            discountRate: 0,
            taxRate: 0,
            items: [{
                id: 'preview-invoice-item-1',
                description: 'Illustrative consultation',
                quantity: 1,
                unitPrice: 50000,
            }],
            notes: 'Preview invoice only.',
        }],
        payments: [{
            id: 'preview-payment-1',
            reference: 'PREVIEW-P-001',
            title: 'Illustrative partial payment',
            invoiceId: 'preview-invoice-1',
            amount: 20000,
            method: 'Bank transfer',
            transactionReference: 'DEMO-TRANSACTION-001',
            date: '2026-12-05',
            status: 'confirmed',
        }],
        refunds: [],
        documents: [{
            id: 'preview-document-1',
            reference: 'PREVIEW-D-001',
            title: 'Illustrative consultation invoice register',
            category: 'Invoice',
            customerId: customer.id,
            invoiceId: 'preview-invoice-1',
            documentReference: 'DEMO-DOCUMENT-001',
            date: '2026-12-05',
            status: 'available',
            notes: 'Metadata only. No actual document is attached.',
        }],
    };
}

export default function FinancePreviewProvider({ children }) {
    const crm = useCrmPreview();
    const property = usePropertyPreview();

    const enabled =
        appConfig.isDevelopment && appConfig.previewEnabled;

    const [records, setRecords] = useState(() =>
        enabled
            ? initialRecords(crm.records.customers, property.properties)
            : {
                sales: [], invoices: [], payments: [],
                refunds: [], documents: [],
            },
    );

    function save(type, record) {
        if (!enabled || !Object.hasOwn(records, type)) {
            return 'Financial preview operations are unavailable.';
        }

        const error = validateFinanceRecord(
            type,
            record,
            records,
            crm.records.customers,
            property.properties,
            crm.records.quotations,
        );

        if (error) return error;

        const next = {
            ...record,
            updatedAt: new Date().toISOString(),
        };

        setRecords(current => ({
            ...current,
            [type]: current[type].some(item => item.id === next.id)
                ? current[type].map(item =>
                    item.id === next.id ? next : item,
                )
                : [...current[type], next],
        }));

        return '';
    }

    function remove(type, id) {
        if (!enabled || !Object.hasOwn(records, type)) {
            return 'Financial preview operations are unavailable.';
        }

        const record = records[type].find(item => item.id === id);

        if (!record) return 'Record not found.';

        if (record.status !== 'draft') {
            return 'Only draft records can be removed.';
        }

        const linked =
            (type === 'sales' &&
                (
                    records.invoices.some(item => item.saleId === id) ||
                    records.documents.some(item => item.saleId === id)
                )) ||
            (type === 'invoices' &&
                (
                    records.payments.some(item => item.invoiceId === id) ||
                    records.documents.some(item => item.invoiceId === id)
                ));

        if (linked) {
            return 'Related financial records prevent removal.';
        }

        setRecords(current => ({
            ...current,
            [type]: current[type].filter(item => item.id !== id),
        }));

        return '';
    }

    return (
        <FinancePreviewContext.Provider value={{
            enabled,
            records,
            save,
            remove,
            customers: crm.records.customers,
            quotations: crm.records.quotations,
            properties: property.properties,
        }}>
            {children}
        </FinancePreviewContext.Provider>
    );
}