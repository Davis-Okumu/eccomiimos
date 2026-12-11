import { X, Pencil } from 'lucide-react';

import { useCrmPreview } from '../../hooks/useCrmPreview.js';
import { crmModules } from '../../features/crm/crm.constants.js';
import { quotationTotals } from '../../features/crm/crm.utils.js';
import { formatMoney } from '../../utils/management.utils.js';

import './CrmRecordDetails.css';

export default function CrmRecordDetails({
    type,
    record,
    onClose,
    onEdit,
}) {
    const { records } = useCrmPreview();
    const config = crmModules[type];

    const related = type === 'customers'
        ? ['leads', 'enquiries', 'appointments', 'quotations'].flatMap(
            collection => records[collection]
                .filter(item => item.customerId === record.id)
                .map(item => ({ ...item, collection })),
        )
        : [];

    const totals = type === 'quotations'
        ? quotationTotals(record)
        : null;

    const locked =
        type === 'quotations' &&
        ['accepted', 'declined', 'cancelled'].includes(record.status);

    return (
        <div className="crm-details">
            <header>
                <div>
                    <span className="crm-eyebrow">{config.singular} details</span>
                    <h2>{record.title}</h2>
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
                        <dd>
                            {field.type === 'customer'
                                ? records.customers.find(
                                    item => item.id === record[field.name],
                                )?.title || 'Unassigned'
                                : String(record[field.name] ?? '') || 'Not provided'}
                        </dd>
                    </div>
                ))}
            </dl>

            {type === 'customers' && (
                <section className="crm-history">
                    <h3>Customer relationship history</h3>

                    {!related.length && (
                        <p>No related preview records.</p>
                    )}

                    {related.map(item => (
                        <article key={`${item.collection}-${item.id}`}>
                            <div>
                                <strong>{item.title}</strong>
                                <small>{crmModules[item.collection].singular}</small>
                            </div>

                            <span className={`crm-status crm-status--${item.status}`}>
                                {item.status}
                            </span>
                        </article>
                    ))}
                </section>
            )}

            {totals && (
                <section className="crm-history">
                    <h3>{record.reference}</h3>

                    {record.items.map(item => (
                        <article key={item.id}>
                            <div>
                                <strong>{item.description}</strong>
                                <small>
                                    {item.quantity} x {formatMoney(item.unitPrice)}
                                </small>
                            </div>
                            <strong>
                                {formatMoney(item.quantity * item.unitPrice)}
                            </strong>
                        </article>
                    ))}

                    <dl className="crm-quotation-details">
                        <div>
                            <dt>Subtotal</dt>
                            <dd>{formatMoney(totals.subtotal)}</dd>
                        </div>
                        <div>
                            <dt>Discount</dt>
                            <dd>{formatMoney(totals.discount)}</dd>
                        </div>
                        <div>
                            <dt>Tax</dt>
                            <dd>{formatMoney(totals.tax)}</dd>
                        </div>
                        <div>
                            <dt>Total quotation</dt>
                            <dd>{formatMoney(totals.total)}</dd>
                        </div>
                    </dl>

                    <p className="crm-muted">
                        Development preview only. Not a binding commercial offer.
                    </p>
                </section>
            )}

            {!locked && (
                <button className="crm-primary" onClick={onEdit}>
                    <Pencil size={16} /> Edit record
                </button>
            )}
        </div>
    );
}