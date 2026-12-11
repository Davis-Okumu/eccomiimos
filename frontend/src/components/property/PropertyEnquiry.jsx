import { useState } from 'react';

import {
    CalendarDays,
    MessageSquare,
    ArrowUpRight,
    Info,
} from 'lucide-react';

import './PropertyEnquiry.css';

export default function PropertyEnquiry({ property }) {
    const [mode, setMode] = useState('enquiry');
    const [notice, setNotice] = useState(false);

    function submit(event) {
        event.preventDefault();

        // Live submission will be connected during API integration.
        // Do not store personal details or simulate a successful request.
        setNotice(true);
    }

    return (
        <aside className="property-enquiry">
            <span className="eyebrow">Start a conversation</span>
            <h2>Interested in this property?</h2>

            <p>
                Tell us what you would like to know or request
                a property viewing.
            </p>

            <div className="property-enquiry__tabs">
                <button
                    type="button"
                    aria-pressed={mode === 'enquiry'}
                    onClick={() => {
                        setMode('enquiry');
                        setNotice(false);
                    }}
                >
                    <MessageSquare size={16} />
                    Enquiry
                </button>

                <button
                    type="button"
                    aria-pressed={mode === 'viewing'}
                    onClick={() => {
                        setMode('viewing');
                        setNotice(false);
                    }}
                >
                    <CalendarDays size={16} />
                    Viewing
                </button>
            </div>

            <div className="property-enquiry__preview">
                <Info size={17} />
                Preview form. Do not enter real personal information.
                Submission is not connected yet.
            </div>

            <form onSubmit={submit} key={mode}>
                <label>
                    Full name
                    <input
                        name="contactName"
                        placeholder="Example Name"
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
                        maxLength={254}
                        required
                    />
                </label>

                <label>
                    Phone number (optional)
                    <input
                        type="tel"
                        name="contactPhone"
                        placeholder="Phone number"
                        maxLength={32}
                    />
                </label>

                {mode === 'viewing' && (
                    <label>
                        Preferred viewing date
                        <input
                            type="date"
                            name="preferredDate"
                            required
                        />
                    </label>
                )}

                <label>
                    Message
                    <textarea
                        name="message"
                        rows={4}
                        maxLength={2000}
                        defaultValue={
                            mode === 'enquiry'
                                ? `I would like to know more about ${property.title}.`
                                : `I would like to request a viewing of ${property.title}.`
                        }
                        required
                    />
                </label>

                <button
                    type="submit"
                    className="property-enquiry__submit"
                >
                    Preview {mode === 'viewing' ? 'Viewing Request' : 'Enquiry'}
                    <ArrowUpRight size={18} />
                </button>

                {notice && (
                    <p role="status" className="property-enquiry__notice">
                        Form validation completed. Nothing was sent
                        or saved. Live submission will be enabled
                        after backend integration.
                    </p>
                )}
            </form>
        </aside>
    );
}
