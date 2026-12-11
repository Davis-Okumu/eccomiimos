import { useState } from 'react';

import {
    ArrowUpRight,
    Info,
    ClipboardList,
} from 'lucide-react';

import {
    constructionServices,
} from '../../data/construction.data.js';

import './QuotationRequestForm.css';

export default function QuotationRequestForm({
    service,
}) {
    const [notice, setNotice] = useState('');

    function submit(event) {
        event.preventDefault();

        const form = event.currentTarget;
        const data = new FormData(form);

        const minimum = data.get('budgetMin');
        const maximum = data.get('budgetMax');

        if (
            minimum !== '' &&
            maximum !== '' &&
            Number(minimum) > Number(maximum)
        ) {
            setNotice(
                'The maximum budget must not be below the minimum budget.',
            );
            return;
        }

        setNotice(
            'Preview validation completed. No quotation request was sent or saved.',
        );
    }

    return (
        <aside className="construction-quotation">
            <div className="construction-quotation__icon">
                <ClipboardList size={27} strokeWidth={1.4} />
            </div>

            <span className="eyebrow">Your next project</span>
            <h2>Request a quotation.</h2>

            <p>
                Describe your proposed project and its
                requirements.
            </p>

            <div className="construction-quotation__preview">
                <Info size={18} />
                <span>
                    Preview only. Use fictional information.
                    Requests are not currently submitted.
                </span>
            </div>

            <form onSubmit={submit}>
                <label>
                    Construction service
                    <select
                        name="service"
                        defaultValue={service?.slug || ''}
                        required
                    >
                        <option value="">Select a service</option>

                        {constructionServices.map(item => (
                            <option
                                key={item.id}
                                value={item.slug}
                            >
                                {item.title}
                            </option>
                        ))}
                    </select>
                </label>

                <label>
                    Full name
                    <input
                        name="contactName"
                        placeholder="Example Name"
                        autoComplete="off"
                        maxLength={200}
                        required
                    />
                </label>

                <label>
                    Email address
                    <input
                        type="email"
                        name="contactEmail"
                        placeholder="name@example.com"
                        autoComplete="off"
                        maxLength={254}
                        required
                    />
                </label>

                <label>
                    Phone number (optional)
                    <input
                        type="tel"
                        name="contactPhone"
                        autoComplete="off"
                        maxLength={32}
                    />
                </label>

                <label>
                    Project title
                    <input
                        name="projectTitle"
                        placeholder="Proposed residential home"
                        maxLength={200}
                        required
                    />
                </label>

                <label>
                    Proposed project location
                    <input
                        name="siteAddress"
                        placeholder="Example location"
                        maxLength={500}
                        required
                    />
                </label>

                <div className="construction-quotation__budgets">
                    <label>
                        Min. budget (KES)
                        <input
                            type="number"
                            name="budgetMin"
                            min="0"
                            max="999999999999"
                            placeholder="Optional"
                        />
                    </label>

                    <label>
                        Max. budget (KES)
                        <input
                            type="number"
                            name="budgetMax"
                            min="0"
                            max="999999999999"
                            placeholder="Optional"
                        />
                    </label>
                </div>

                <label>
                    Preferred start date (optional)
                    <input
                        type="date"
                        name="preferredStartDate"
                    />
                </label>

                <label>
                    Project requirements
                    <textarea
                        name="requirements"
                        rows={5}
                        maxLength={5000}
                        placeholder="Describe your proposed project..."
                        required
                    />
                </label>

                <button type="submit">
                    Preview quotation request
                    <ArrowUpRight size={18} />
                </button>

                {notice && (
                    <p role="status" className="construction-quotation__notice">
                        {notice}
                    </p>
                )}
            </form>
        </aside>
    );
}
