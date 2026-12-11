import { useState } from 'react';
import { X, Save } from 'lucide-react';

import { useFinancePreview } from '../../hooks/useFinancePreview.js';
import { createPreviewId } from '../../utils/management.utils.js';

import { financeModules } from
    '../../features/finance/finance.constants.js';

import { availableStatuses } from
    '../../features/finance/finance.validation.js';

import {
    money,
    invoiceBalance,
    reservedRefunds,
} from '../../features/finance/finance.utils.js';

import QuotationItems from './QuotationItems.jsx';
import './FinanceRecordForm.css';

export default function FinanceRecordForm({ type, record, onClose }) {
    const finance = useFinancePreview();
    const config = financeModules[type];

    const [values, setValues] = useState(() => ({
        ...Object.fromEntries(
            config.fields.map(field => [field.name, '']),
        ),
        status: config.statuses[0],
        ...(type === 'invoices' ? {
            items: [{
                id: createPreviewId('invoice-item'),
                description: '',
                quantity: 1,
                unitPrice: 0,
            }],
            discountRate: 0,
            taxRate: 0,
        } : {}),
        ...record,
    }));

    const [error, setError] = useState('');

    const invoiceLocked =
        type === 'invoices' && record?.status === 'issued';

    const refundLocked =
        type === 'refunds' && record?.status === 'approved';

    function change(name, value) {
        setValues(current => {
            const next = { ...current, [name]: value };

            if (name === 'customerId') {
                if (Object.hasOwn(next, 'saleId')) next.saleId = '';
                if (Object.hasOwn(next, 'quotationId')) next.quotationId = '';
            }

            return next;
        });

        setError('');
    }

    function optionsFor(field) {
        switch (field.type) {
            case 'customer':
                return finance.customers;

            case 'property':
                return finance.properties;

            case 'sale':
                return finance.records.sales.filter(item =>
                    item.status !== 'cancelled' &&
                    (!values.customerId ||
                        item.customerId === values.customerId),
                );

            case 'quotation':
                return finance.quotations.filter(item =>
                    item.status === 'accepted' &&
                    item.customerId === values.customerId,
                );

            case 'invoice':
                return finance.records.invoices.filter(item =>
                    (type === 'documents' || item.status === 'issued') &&
                    (!values.customerId ||
                        item.customerId === values.customerId),
                );

            case 'payment':
                return finance.records.payments.filter(
                    item => item.status === 'confirmed',
                );

            default:
                return null;
        }
    }

    function submit(event) {
        event.preventDefault();

        const next = {
            ...values,
            id: record?.id || createPreviewId(type),
            reference: record?.reference ||
                `PREVIEW-${type.slice(0, 1).toUpperCase()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        };

        for (const field of config.fields) {
            if (typeof next[field.name] === 'string') {
                next[field.name] = next[field.name].trim();
            }

            if (field.type === 'number') {
                next[field.name] = Number(next[field.name]);
            }
        }

        if (type === 'invoices' && !invoiceLocked) {
            next.discountRate = Number(next.discountRate);
            next.taxRate = Number(next.taxRate);

            next.items = next.items.map(item => ({
                ...item,
                description: item.description.trim(),
                quantity: Number(item.quantity),
                unitPrice: Number(item.unitPrice),
            }));
        }

        const result = finance.save(type, next);

        if (result) {
            setError(result);
            return;
        }

        onClose();
    }

    const invoice = finance.records.invoices.find(
        item => item.id === values.invoiceId,
    );

    const payment = finance.records.payments.find(
        item => item.id === values.paymentId,
    );

    return (
        <form className="finance-editor crm-editor" onSubmit={submit}>
            <header className="crm-editor-header">
                <div>
                    <span>Financial management</span>
                    <h2>
                        {record ? 'Edit' : 'Create'} {config.singular.toLowerCase()}
                    </h2>
                </div>

                <button
                    type="button"
                    className="crm-icon-button"
                    onClick={onClose}
                    aria-label="Close editor"
                >
                    <X size={20} />
                </button>
            </header>

            <div className="finance-form-notice">
                Preview only. No actual commercial or financial action occurs.
            </div>

            <div className="crm-editor-grid">
                {config.fields.map(field => {
                    const options = optionsFor(field);

                    const disabled =
                        (invoiceLocked && !['title', 'notes'].includes(field.name)) ||
                        (refundLocked && ['paymentId', 'amount'].includes(field.name));

                    return (
                        <label
                            key={field.name}
                            className={field.type === 'textarea' ? 'crm-wide' : ''}
                        >
                            <span>
                                {field.label}{field.required ? ' *' : ''}
                            </span>

                            {options ? (
                                <select
                                    required={field.required}
                                    disabled={disabled}
                                    value={values[field.name] ?? ''}
                                    onChange={event =>
                                        change(field.name, event.target.value)
                                    }
                                >
                                    <option value="">Select record</option>
                                    {options.map(item => (
                                        <option key={item.id} value={item.id}>
                                            {item.title || item.name || item.reference || item.id}
                                        </option>
                                    ))}
                                </select>
                            ) : field.options ? (
                                <select
                                    required={field.required}
                                    disabled={disabled}
                                    value={values[field.name] ?? ''}
                                    onChange={event =>
                                        change(field.name, event.target.value)
                                    }
                                >
                                    <option value="">Select option</option>
                                    {field.options.map(option => (
                                        <option key={option}>{option}</option>
                                    ))}
                                </select>
                            ) : field.type === 'textarea' ? (
                                <textarea
                                    required={field.required}
                                    disabled={disabled}
                                    rows={4}
                                    maxLength={5000}
                                    value={values[field.name] ?? ''}
                                    onChange={event =>
                                        change(field.name, event.target.value)
                                    }
                                />
                            ) : (
                                <input
                                    required={field.required}
                                    disabled={disabled}
                                    type={field.type || 'text'}
                                    min={field.type === 'number' ? '0.01' : undefined}
                                    max={field.type === 'number' ? '100000000000' : undefined}
                                    step={field.type === 'number' ? '0.01' : undefined}
                                    maxLength={250}
                                    value={values[field.name] ?? ''}
                                    onChange={event =>
                                        change(field.name, event.target.value)
                                    }
                                />
                            )}
                        </label>
                    );
                })}

                <label>
                    <span>Status</span>
                    <select
                        value={values.status}
                        onChange={event => change('status', event.target.value)}
                    >
                        {availableStatuses(type, record).map(status => (
                            <option key={status} value={status}>
                                {status.replaceAll('-', ' ')}
                            </option>
                        ))}
                    </select>
                </label>
            </div>

            {type === 'invoices' && !invoiceLocked && (
                <QuotationItems values={values} onChange={change} />
            )}

            {invoiceLocked && (
                <p className="finance-form-notice">
                    Issued invoice amounts and relationships are locked.
                </p>
            )}

            {type === 'payments' && invoice && (
                <div className="finance-balance-panel">
                    <span>Outstanding invoice balance</span>
                    <strong>
                        {money(invoiceBalance(
                            invoice,
                            finance.records,
                            record?.id,
                        ).balance)}
                    </strong>
                </div>
            )}

            {type === 'refunds' && payment && (
                <div className="finance-balance-panel">
                    <span>Remaining refundable amount</span>
                    <strong>
                        {money(Math.max(
                            0,
                            Number(payment.amount) -
                                reservedRefunds(
                                    payment.id,
                                    finance.records,
                                    record?.id,
                                ),
                        ))}
                    </strong>
                </div>
            )}

            {error && (
                <p className="crm-error" role="alert">{error}</p>
            )}

            <footer className="crm-editor-footer">
                <button
                    type="button"
                    className="crm-secondary"
                    onClick={onClose}
                >
                    Cancel
                </button>

                <button type="submit" className="crm-primary">
                    <Save size={17} /> Save preview
                </button>
            </footer>
        </form>
    );
}