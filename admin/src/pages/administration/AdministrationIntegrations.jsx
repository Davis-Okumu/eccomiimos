import { useState } from 'react';

import {
    Mail,
    MessageSquare,
    Wallet,
    Database,
    MapPin,
    BarChart3,
    Save,
    Plug,
} from 'lucide-react';

import { useAdministrationPreview } from
    '../../hooks/useAdministrationPreview.js';

import { integrationDefinitions } from
    '../../features/administration/administration.constants.js';

import './AdministrationIntegrations.css';

const icons = {
    email: Mail,
    sms: MessageSquare,
    payments: Wallet,
    storage: Database,
    maps: MapPin,
    analytics: BarChart3,
};

function IntegrationCard({ definition, configuration }) {
    const administration = useAdministrationPreview();

    const [values, setValues] = useState({
        ...configuration,
    });

    const [message, setMessage] = useState('');

    const Icon = icons[definition.id] || Plug;

    return (
        <article className="adm-integration-card">
            <header>
                <div className="adm-integration-icon">
                    <Icon size={26} />
                </div>

                <span className="adm-status">
                    Not connected
                </span>
            </header>

            <h2>{definition.title}</h2>
            <p>{definition.description}</p>

            <form onSubmit={event => {
                event.preventDefault();

                const error = administration.saveIntegration(
                    definition.id,
                    values,
                );

                setMessage(
                    error || 'Integration preference saved.',
                );
            }}>
                <div className="adm-form-grid">
                    <label className="adm-wide">
                        <span>Preferred provider</span>

                        <select
                            value={values.provider}
                            onChange={event => {
                                setValues(current => ({
                                    ...current,
                                    provider: event.target.value,
                                    enabled: event.target.value === 'Not configured'
                                        ? false
                                        : current.enabled,
                                }));

                                setMessage('');
                            }}
                        >
                            {definition.providers.map(provider => (
                                <option key={provider} value={provider}>
                                    {provider}
                                </option>
                            ))}
                        </select>
                    </label>

                    <label className="adm-toggle-field adm-wide">
                        <span>Planned integration</span>

                        <input
                            type="checkbox"
                            disabled={values.provider === 'Not configured'}
                            checked={values.enabled}
                            onChange={event => {
                                setValues(current => ({
                                    ...current,
                                    enabled: event.target.checked,
                                }));

                                setMessage('');
                            }}
                        />
                    </label>
                </div>

                <div className="adm-integration-note">
                    Credentials and connection testing will be configured
                    through the backend integration process.
                </div>

                {message && (
                    <p className="adm-message" role="status">
                        {message}
                    </p>
                )}

                <button type="submit" className="adm-primary">
                    <Save size={16} />
                    Save preference
                </button>
            </form>
        </article>
    );
}

export default function AdministrationIntegrations() {
    const administration = useAdministrationPreview();
    const { integrations } = administration.state;

    return (
        <section className="adm-integration-grid">
            {integrationDefinitions.map(definition => (
                <IntegrationCard
                    key={definition.id}
                    definition={definition}
                    configuration={integrations[definition.id]}
                />
            ))}
        </section>
    );
}