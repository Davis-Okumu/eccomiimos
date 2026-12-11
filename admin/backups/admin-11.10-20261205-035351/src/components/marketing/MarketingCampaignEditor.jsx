import { useState } from 'react';
import { Save, Users } from 'lucide-react';
import { useMarketingPreview } from '../../hooks/useMarketingPreview.js';
import { audienceTypes } from '../../features/marketing/marketing.constants.js';
import { eligibleSubscribers } from '../../features/marketing/marketing.utils.js';
import MarketingEmailPreview from './MarketingEmailPreview.jsx';

export default function MarketingCampaignEditor({
    initial,
    kind,
    onClose,
}) {
    const { data, saveCampaign } = useMarketingPreview();

    const [values, setValues] = useState(() => ({
        name: '',
        templateId: '',
        audience: 'confirmed_subscribers',
        kind,
        ...initial,
    }));

    const [error, setError] = useState('');

    const template = data.templates.find(
        item => item.id === values.templateId
    );

    const recipients = eligibleSubscribers(
        data.subscribers,
        data.suppressions,
        values.audience
    );

    function change(field, value) {
        setValues(previous => ({ ...previous, [field]: value }));
    }

    function submit(event) {
        event.preventDefault();

        const result = saveCampaign(values);

        if (result) {
            setError(result);
        } else {
            onClose();
        }
    }

    return (
        <section className="mk-panel">
            <div className="mk-panel-header">
                <div>
                    <span className="mk-eyebrow">CAMPAIGN STUDIO</span>
                    <h2>{initial ? 'Edit' : 'Create'} {kind}</h2>
                </div>

                <button className="mk-secondary" onClick={onClose}>
                    Close
                </button>
            </div>

            <div className="mk-composer-grid">
                <form className="mk-form" onSubmit={submit}>
                    <label>
                        Internal campaign name
                        <input
                            required
                            maxLength={150}
                            value={values.name}
                            onChange={event => change('name', event.target.value)}
                        />
                    </label>

                    <label>
                        Email template
                        <select
                            required
                            value={values.templateId}
                            onChange={event => change('templateId', event.target.value)}
                        >
                            <option value="">Select a template</option>

                            {data.templates.map(item => (
                                <option key={item.id} value={item.id}>
                                    {item.name}
                                </option>
                            ))}
                        </select>
                    </label>

                    <label>
                        Target audience
                        <select
                            value={values.audience}
                            onChange={event => change('audience', event.target.value)}
                        >
                            {audienceTypes.map(([value, label]) => (
                                <option key={value} value={value}>{label}</option>
                            ))}
                        </select>
                    </label>

                    <div className="mk-audience-summary">
                        <Users size={25} />

                        <div>
                            <strong>{recipients.length} eligible recipients</strong>
                            <p>Confirmed consent and suppression checks applied.</p>
                        </div>
                    </div>

                    {values.audience !== 'confirmed_subscribers' && (
                        <p className="mk-notice">
                            Custom segmentation is preview-only and is not
                            supported by the current backend campaign contract.
                        </p>
                    )}

                    {error && <p className="mk-error" role="alert">{error}</p>}

                    <div className="mk-actions">
                        <button className="mk-primary" type="submit">
                            <Save size={16} /> Save draft
                        </button>

                        <button
                            className="mk-secondary"
                            type="button"
                            onClick={onClose}
                        >
                            Cancel
                        </button>
                    </div>
                </form>

                <MarketingEmailPreview template={template} />
            </div>
        </section>
    );
}