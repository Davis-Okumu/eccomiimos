import { X, Pencil } from 'lucide-react';

import { useFinancePreview } from '../../hooks/useFinancePreview.js';
import { financeModules } from '../../features/finance/finance.constants.js';

import {
    money,
    invoiceBalance,
    completedRefunds,
} from '../../features/finance/finance.utils.js';

import { isFinanciallyLocked } from
    '../../features/finance/finance.validation.js';

import './FinanceRecordDetails.css';

export default function FinanceRecordDetails({
    type, record, onClose, onEdit,
}) {
    const finance = useFinancePreview();

    const config = financeModules[type];

    const relationships = {
        customer: finance.customers,
        property: finance.properties,
        sale: finance.records.sales,
        invoice: finance.records.invoices,
        quotation: finance.quotations,
        payment: finance.records.payments,
    };

    const balance = type === 'invoices'
        ? invoiceBalance(record, finance.records)
        : null;

    function display(field) {
        const value = record[field.name];

        if (relationships[field.type]) {
            const related = relationships[field.type].find(
                item => item.id === value,
            );

            return related
                ? related.title || related.name || related.reference || related.id
                : value ? 'Related record unavailable' : 'Not linked';
        }

        if (field.type === 'number') return money(value);

        return String(value ?? '') || 'Not provided';
    }

    return (
        <div className="finance-details crm-details">
            <header>
                <div>
                    <span className="crm-eyebrow">{config.singular} details</span>
                    <h2>{record.title}</h2>
                    <p>{record.reference}</p>

                    <span className={`crm-status crm-status--${record.status}`}>
                        {record.status.replaceAll('-', ' ')}
                    </span>
                </div>

                <button
                    className="crm-icon-button"
                    onClick={onClose}
                    aria-label="Close details"
                >
                    <X size={20} />
                </button>
            </header>

            <dl className="crm-detail-fields">
                {config.fields.map(field => (
                    <div key={field.name}>
                        <dt>{field.label}</dt>
                        <dd>{display(field)}</dd>
                    </div>
                ))}
            </dl>

            {balance && (
                <section className="finance-detail-summary">
                    <h3>Invoice line items</h3>

                    {record.items.map(item => (
                        <div className="finance-detail-line" key={item.id}>
                            <div>
                                <strong>{item.description}</strong>
                                <small>
                                    {item.quantity} x {money(item.unitPrice)}
                                </small>
                            </div>

                            <strong>
                                {money(item.quantity * item.unitPrice)}
                            </strong>
                        </div>
                    ))}

                    <dl>
                        <div>
                            <dt>Invoice total</dt>
                            <dd>{money(balance.total)}</dd>
                        </div>
                        <div>
                            <dt>Confirmed payments</dt>
                            <dd>{money(balance.received)}</dd>
                        </div>
                        <div>
                            <dt>Completed refunds</dt>
                            <dd>{money(balance.refunded)}</dd>
                        </div>
                        <div>
                            <dt>Net payments</dt>
                            <dd>{money(balance.net)}</dd>
                        </div>
                        <div className="finance-detail-total">
                            <dt>Outstanding balance</dt>
                            <dd>{money(balance.balance)}</dd>
                        </div>
                    </dl>
                </section>
            )}

            {type === 'payments' && (
                <section className="finance-detail-summary">
                    <h3>Payment reconciliation</h3>
                    <p>
                        Completed refunds: {money(
                            completedRefunds(record.id, finance.records),
                        )}
                    </p>
                    <p>
                        Net confirmed amount: {money(
                            record.status === 'confirmed'
                                ? Number(record.amount) -
                                    completedRefunds(record.id, finance.records)
                                : 0,
                        )}
                    </p>
                </section>
            )}

            <p className="finance-form-notice">
                Illustrative development record. Not an official financial
                statement, receipt or legal document.
            </p>

            {!isFinanciallyLocked(type, record) && (
                <button className="crm-primary" onClick={onEdit}>
                    <Pencil size={16} /> Edit record
                </button>
            )}
        </div>
    );
}