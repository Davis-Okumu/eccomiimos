import { useState } from 'react';
import { ArrowUpRight, Info } from 'lucide-react';

import './ContactForm.css';

const categories = [
    { value: 'property', label: 'Property enquiry' },
    { value: 'viewing', label: 'Property viewing' },
    { value: 'construction', label: 'Construction services' },
    { value: 'quotation', label: 'Construction quotation' },
    { value: 'project', label: 'Project information' },
    { value: 'general', label: 'General enquiry' },
];

export default function ContactForm({
    initialCategory = '',
}) {
    const [notice, setNotice] = useState('');

    const selected = categories.some(
        item => item.value === initialCategory,
    ) ? initialCategory : '';

    function submit(event) {
        event.preventDefault();

        const data = new FormData(event.currentTarget);

        const name = String(
            data.get('contactName') || '',
        ).trim();

        const subject = String(
            data.get('subject') || '',
        ).trim();

        const message = String(
            data.get('message') || '',
        ).trim();

        if (
            name.length < 2 ||
            subject.length < 3 ||
            message.length < 10
        ) {
            setNotice(
                'Please provide a name, subject and a meaningful message.',
            );

            return;
        }

        setNotice(
            'Preview validation completed. No enquiry was sent or saved.',
        );
    }

    return (
        <section className="contact-form-panel">
            <span className="eyebrow">Start a conversation</span>
            <h2>Tell us what you have in mind.</h2>

            <p>
                Share your proposed requirements through
                the enquiry interface.
            </p>

            <div className="contact-form-preview">
                <Info size={20} />

                <span>
                    Preview only. Use fictional information.
                    This form does not send or store enquiries.
                </span>
            </div>

            <form onSubmit={submit}>
                <div className="contact-form-row">
                    <label className="info-field">
                        Full name
                        <input
                            name="contactName"
                            placeholder="Example Name"
                            autoComplete="off"
                            minLength={2}
                            maxLength={200}
                            required
                        />
                    </label>

                    <label className="info-field">
                        Email address
                        <input
                            name="contactEmail"
                            type="email"
                            placeholder="name@example.com"
                            autoComplete="off"
                            maxLength={254}
                            required
                        />
                    </label>
                </div>

                <div className="contact-form-row">
                    <label className="info-field">
                        Phone number (optional)
                        <input
                            name="contactPhone"
                            type="tel"
                            autoComplete="off"
                            maxLength={32}
                            placeholder="Optional"
                        />
                    </label>

                    <label className="info-field">
                        Enquiry type
                        <select
                            name="category"
                            defaultValue={selected}
                            required
                        >
                            <option value="">
                                Select enquiry type
                            </option>

                            {categories.map(category => (
                                <option
                                    key={category.value}
                                    value={category.value}
                                >
                                    {category.label}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>

                <label className="info-field">
                    Subject
                    <input
                        name="subject"
                        minLength={3}
                        maxLength={200}
                        placeholder="How can we help?"
                        required
                    />
                </label>

                <label className="info-field">
                    Your message
                    <textarea
                        name="message"
                        rows={7}
                        minLength={10}
                        maxLength={5000}
                        placeholder="Describe your enquiry..."
                        required
                    />
                </label>

                <button
                    type="submit"
                    className="info-action"
                >
                    Preview enquiry
                    <ArrowUpRight size={18} />
                </button>

                {notice && (
                    <p
                        className="contact-form-notice"
                        role="status"
                    >
                        {notice}
                    </p>
                )}
            </form>
        </section>
    );
}
