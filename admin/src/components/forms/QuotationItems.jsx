import { Plus, Trash2 } from 'lucide-react';

import { createPreviewId } from '../../utils/management.utils.js';
import { quotationTotals } from '../../features/crm/crm.utils.js';

import './QuotationItems.css';

const money = value => new Intl.NumberFormat('en-KE', {
    style: 'currency',
    currency: 'KES',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
}).format(value);

export default function QuotationItems({ values, onChange }) {
    const items = values.items || [];
    const totals = quotationTotals(values);

    function update(id, name, value) {
        onChange('items', items.map(item =>
            item.id === id
                ? { ...item, [name]: value }
                : item,
        ));
    }

    function addItem() {
        if (items.length >= 100) return;

        onChange('items', [
            ...items,
            {
                id: createPreviewId('quotation-item'),
                description: '',
                quantity: 1,
                unitPrice: 0,
            },
        ]);
    }

    return (
        <section className="quotation-builder">
            <header>
                <div>
                    <h3>Quotation line items</h3>
                    <p>Define the services, materials or work being quoted.</p>
                </div>
                <button
                    type="button"
                    className="crm-secondary"
                    onClick={addItem}
                    disabled={items.length >= 100}
                >
                    <Plus size={16} /> Add item
                </button>
            </header>

            <div className="quotation-items">
                {items.map((item, index) => (
                    <article key={item.id}>
                        <label className="quotation-description">
                            <span>Item {index + 1}</span>
                            <input
                                required
                                maxLength={500}
                                placeholder="Description of work"
                                value={item.description}
                                onChange={event =>
                                    update(item.id, 'description', event.target.value)
                                }
                            />
                        </label>

                        <label>
                            <span>Quantity</span>
                            <input
                                required
                                type="number"
                                min="0.01"
                                max="1000000"
                                step="0.01"
                                value={item.quantity}
                                onChange={event =>
                                    update(item.id, 'quantity', event.target.value)
                                }
                            />
                        </label>

                        <label>
                            <span>Unit price (KES)</span>
                            <input
                                required
                                type="number"
                                min="0"
                                max="1000000000"
                                step="0.01"
                                value={item.unitPrice}
                                onChange={event =>
                                    update(item.id, 'unitPrice', event.target.value)
                                }
                            />
                        </label>

                        <div className="quotation-line-total">
                            <span>Amount</span>
                            <strong>
                                {money(
                                    (Number(item.quantity) || 0) *
                                    (Number(item.unitPrice) || 0),
                                )}
                            </strong>
                        </div>

                        <button
                            type="button"
                            className="crm-icon-button"
                            aria-label={`Remove item ${index + 1}`}
                            disabled={items.length <= 1}
                            onClick={() =>
                                onChange(
                                    'items',
                                    items.filter(entry => entry.id !== item.id),
                                )
                            }
                        >
                            <Trash2 size={17} />
                        </button>
                    </article>
                ))}
            </div>

            <div className="quotation-summary">
                <div className="quotation-rates">
                    <label>
                        <span>Discount (%)</span>
                        <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            value={values.discountRate}
                            onChange={event =>
                                onChange('discountRate', event.target.value)
                            }
                        />
                    </label>

                    <label>
                        <span>Tax (%)</span>
                        <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            value={values.taxRate}
                            onChange={event =>
                                onChange('taxRate', event.target.value)
                            }
                        />
                    </label>

                    <p>
                        Tax is applied after the discount.
                        Rates are illustrative and manually configured.
                    </p>
                </div>

                <dl>
                    <div>
                        <dt>Subtotal</dt>
                        <dd>{money(totals.subtotal)}</dd>
                    </div>
                    <div>
                        <dt>Discount</dt>
                        <dd>- {money(totals.discount)}</dd>
                    </div>
                    <div>
                        <dt>Taxable amount</dt>
                        <dd>{money(totals.taxable)}</dd>
                    </div>
                    <div>
                        <dt>Tax</dt>
                        <dd>{money(totals.tax)}</dd>
                    </div>
                    <div className="quotation-grand-total">
                        <dt>Total</dt>
                        <dd>{money(totals.total)}</dd>
                    </div>
                </dl>
            </div>
        </section>
    );
}