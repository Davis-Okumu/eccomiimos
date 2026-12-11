import { useState } from 'react';
import { Monitor, Smartphone } from 'lucide-react';
import { safeMarketingUrl } from '../../features/marketing/marketing.utils.js';
import './MarketingEmailPreview.css';

export default function MarketingEmailPreview({ template }) {
    const [mobile, setMobile] = useState(false);

    if (!template) {
        return <div className="mk-empty">Select an email template.</div>;
    }

    return (
        <section className="mk-email-preview">
            <div className="mk-email-toolbar">
                <strong>Email preview</strong>

                <div className="mk-device-controls">
                    <button
                        type="button"
                        aria-label="Desktop preview"
                        aria-pressed={!mobile}
                        onClick={() => setMobile(false)}
                    >
                        <Monitor size={17} />
                    </button>

                    <button
                        type="button"
                        aria-label="Mobile preview"
                        aria-pressed={mobile}
                        onClick={() => setMobile(true)}
                    >
                        <Smartphone size={17} />
                    </button>
                </div>
            </div>

            <div className="mk-email-stage">
                <article className={`mk-email ${mobile ? 'mk-email-mobile' : ''}`}>
                    <div className="mk-email-subject">
                        Subject: {template.subject || 'Untitled email'}
                    </div>

                    <header className="mk-email-brand">
                        <strong>ECCOMIIMOS</strong>
                        <span>REAL ESTATE & CONSTRUCTION</span>
                    </header>

                    <div className="mk-email-body">
                        {(template.blocks || []).map(block => {
                            switch (block.type) {
                                case 'heading':
                                    return <h2 key={block.id}>{block.text}</h2>;

                                case 'text':
                                    return <p key={block.id}>{block.text}</p>;

                                case 'divider':
                                    return <hr key={block.id} />;

                                case 'image':
                                    return (
                                        <div key={block.id} className="mk-email-image">
                                            <span>Image placeholder</span>
                                            <small>{block.text}</small>
                                            <small>
                                                {safeMarketingUrl(block.url)
                                                    ? 'HTTPS image configured'
                                                    : 'Image URL required'}
                                            </small>
                                        </div>
                                    );

                                case 'button':
                                    return (
                                        <div key={block.id} className="mk-email-cta">
                                            {block.text || 'Call to action'}
                                        </div>
                                    );

                                default:
                                    return null;
                            }
                        })}
                    </div>

                    <footer className="mk-email-footer">
                        <strong>ECCOMIIMOS</strong>
                        <p>Real Estate & Construction</p>
                        <span>Unsubscribe | Manage preferences</span>
                        <small>Illustrative footer - not an active email.</small>
                    </footer>
                </article>
            </div>
        </section>
    );
}