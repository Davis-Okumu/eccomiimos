import { useState } from 'react';
import { Save, X } from 'lucide-react';

import { useCrmPreview } from '../../hooks/useCrmPreview.js';
import { createPreviewId } from '../../utils/management.utils.js';
import { crmModules } from '../../features/crm/crm.constants.js';

import QuotationItems from './QuotationItems.jsx';
import './CrmRecordForm.css';

export default function CrmRecordForm({ type, record, onClose }) {
    const { records, save } = useCrmPreview();
    const config = crmModules[type];

    const [values, setValues] = useState(() => ({
        ...Object.fromEntries(
            config.fields.map(field => [field.name, '']),
        ),
        status: config.statuses[0],
        ...(type === 'appointments' ? { duration: 60 } : {}),
        ...(type === 'quotations' ? {
            items: [{
                id: createPreviewId('quotation-item'),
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

    function change(name, value) {
        setValues(current => ({ ...current, [name]: value }));
        setError('');
    }

    function submit(event) {
        event.preventDefault();

        const next = {
            ...values,
            id: record?.id || createPreviewId(type),
        };

        for (const field of config.fields) {
            if (typeof next[field.name] === 'string') {
                next[field.name] = next[field.name].trim();
            }

            if (field.type === 'number') {
                next[field.name] = next[field.name] === ''
                    ? null
                    : Number(next[field.name]);
            }
        }

        if (type === 'quotations') {
            next.reference = record?.reference ||
                `PREVIEW-Q-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

            next.discountRate = Number(next.discountRate);
            next.taxRate = Number(next.taxRate);

            next.items = next.items.map(item => ({
                ...item,
                description: item.description.trim(),
                quantity: Number(item.quantity),
                unitPrice: Number(item.unitPrice),
            }));
        }

        const result = save(type, next);

        if (result) {
            setError(result);
            return;
        }

        onClose();
    }

    const statuses = config.statuses.filter(status =>
        type !== 'leads' ||
        status !== 'converted' ||
        record?.status === 'converted',
    );

    return (
        <form className="crm-editor" onSubmit={submit}>
            <header className="crm-editor-header">
                <div>
                    <span>Customer relations</span>
                    <h2>
                        {record ? 'Edit' : 'Create'} {config.singular.toLowerCase()}
                    </h2>
                </div>

                <button
                    type="button"
                    className="crm-icon-button"
                    aria-label="Close editor"
                    onClick={onClose}
                >
                    <X size={20} />
                </button>
            </header>

            <div className="crm-editor-grid">
                {config.fields.map(field => (
                    <label
                        key={field.name}
                        className={field.type === 'textarea' ? 'crm-wide' : ''}
                    >
                        <span>
                            {field.label}{field.required ? ' *' : ''}
                        </span>

                        {field.type === 'customer' ? (
                            <select
                                required={field.required}
                                value={values[field.name]}
                                onChange={event =>
                                    change(field.name, event.target.value)
                                }
                            >
                                <option value="">Select customer</option>
                                {records.customers
                                    .filter(item =>
                                        item.status === 'active' ||
                                        item.id === values[field.name],
                                    )
                                    .map(item => (
                                        <option key={item.id} value={item.id}>
                                            {item.title}
                                        </option>
                                    ))}
                            </select>
                        ) : field.options ? (
                            <select
                                value={values[field.name]}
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
                                type={field.type || 'text'}
                                min={field.type === 'number' ? 0 : undefined}
                                step={field.type === 'number' ? 'any' : undefined}
                                maxLength={250}
                                value={values[field.name] ?? ''}
                                onChange={event =>
                                    change(field.name, event.target.value)
                                }
                            />
                        )}
                    </label>
                ))}

                <label>
                    <span>Status</span>
                    <select
                        value={values.status}
                        onChange={event => change('status', event.target.value)}
                    >
                        {statuses.map(status => (
                            <option key={status} value={status}>
                                {status.replaceAll('-', ' ')}
                            </option>
                        ))}
                    </select>
                </label>
            </div>

            {type === 'quotations' && (
                <QuotationItems values={values} onChange={change} />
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