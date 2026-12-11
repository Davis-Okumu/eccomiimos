import { useState } from 'react';

import {
    Building2,
    Globe,
    Palette,
    Bell,
    Save,
} from 'lucide-react';

import { useAdministrationPreview } from
    '../../hooks/useAdministrationPreview.js';

import { settingsSections } from
    '../../features/administration/administration.constants.js';

import './AdministrationSettings.css';

const icons = {
    company: Building2,
    regional: Globe,
    branding: Palette,
    notifications: Bell,
};

export default function AdministrationSettings() {
    const administration = useAdministrationPreview();
    const { settings } = administration.state;

    const [values, setValues] = useState({ ...settings });
    const [message, setMessage] = useState('');

    function change(name, value) {
        setValues(current => ({
            ...current,
            [name]: value,
        }));

        setMessage('');
    }

    return (
        <form
            className="adm-settings-workspace"
            onSubmit={event => {
                event.preventDefault();

                const error = administration.saveSettings(values);

                setMessage(
                    error || 'Preview settings saved.',
                );
            }}
        >
            {settingsSections.map(section => {
                const Icon = icons[section.id];

                return (
                    <section
                        className="adm-panel adm-panel-padding"
                        key={section.id}
                    >
                        <header className="adm-settings-heading">
                            <div className="adm-settings-icon">
                                <Icon size={23} />
                            </div>

                            <div>
                                <h2>{section.title}</h2>
                                <p>{section.description}</p>
                            </div>
                        </header>

                        <div className="adm-form-grid">
                            {section.fields.map(field => (
                                field.type === 'checkbox' ? (
                                    <label
                                        className="adm-toggle-field adm-wide"
                                        key={field.name}
                                    >
                                        <span>{field.label}</span>

                                        <input
                                            type="checkbox"
                                            checked={Boolean(values[field.name])}
                                            onChange={event =>
                                                change(field.name, event.target.checked)
                                            }
                                        />
                                    </label>
                                ) : (
                                    <label
                                        key={field.name}
                                        className={field.wide ? 'adm-wide' : ''}
                                    >
                                        <span>{field.label}</span>

                                        {field.options ? (
                                            <select
                                                value={values[field.name]}
                                                onChange={event =>
                                                    change(field.name, event.target.value)
                                                }
                                            >
                                                {field.options.map(option => (
                                                    <option key={option} value={option}>
                                                        {option}
                                                    </option>
                                                ))}
                                            </select>
                                        ) : (
                                            <input
                                                type={field.type || 'text'}
                                                required={field.required}
                                                maxLength={500}
                                                value={values[field.name]}
                                                onChange={event =>
                                                    change(field.name, event.target.value)
                                                }
                                            />
                                        )}
                                    </label>
                                )
                            ))}
                        </div>

                        {section.id === 'branding' && (
                            <div
                                className="adm-brand-preview"
                                style={{ backgroundColor: values.primaryColor }}
                            >
                                <span style={{ color: values.accentColor }}>
                                    BRAND PREVIEW
                                </span>

                                <h2>{values.companyName}</h2>
                                <p>{values.tagline}</p>

                                <div
                                    className="adm-brand-accent"
                                    style={{ backgroundColor: values.accentColor }}
                                />
                            </div>
                        )}
                    </section>
                );
            })}

            {message && (
                <div className="adm-message" role="status">
                    {message}
                </div>
            )}

            <footer className="adm-settings-footer">
                <div>
                    <strong>Configuration changes</strong>

                    <p>
                        Settings remain temporary and do not affect live services.
                    </p>
                </div>

                <div>
                    <button
                        type="button"
                        className="adm-secondary"
                        onClick={() => {
                            setValues({ ...settings });
                            setMessage('');
                        }}
                    >
                        Discard changes
                    </button>

                    <button className="adm-primary" type="submit">
                        <Save size={17} />
                        Save settings
                    </button>
                </div>
            </footer>
        </form>
    );
}