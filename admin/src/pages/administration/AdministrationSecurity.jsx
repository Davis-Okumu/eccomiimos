import { useState } from 'react';

import {
    ShieldCheck,
    Smartphone,
    Monitor,
    Lock,
    Save,
    AlertTriangle,
} from 'lucide-react';

import { useAdministrationPreview } from
    '../../hooks/useAdministrationPreview.js';

import {
    AdministrationStats,
    AdministrationDialog,
} from './AdministrationAccounts.jsx';

import './AdministrationSecurity.css';

export default function AdministrationSecurity() {
    const administration = useAdministrationPreview();

    const { administrators, sessions, security } =
        administration.state;

    const [policy, setPolicy] = useState({ ...security });
    const [message, setMessage] = useState('');
    const [selectedSession, setSelectedSession] = useState(null);

    function change(name, value) {
        setPolicy(current => ({
            ...current,
            [name]: value,
        }));

        setMessage('');
    }

    return (
        <>
            <AdministrationStats items={[
                ['Administrator accounts', administrators.length, ShieldCheck],
                ['MFA enrolled', administrators.filter(item => item.mfaEnabled).length, Smartphone],
                ['Active preview sessions', sessions.filter(item => item.status === 'active').length, Monitor],
                ['Protected accounts', administrators.filter(item => item.protected).length, Lock],
            ]} />

            <section className="adm-security-warning">
                <AlertTriangle size={23} />

                <div>
                    <strong>Security enforcement is not connected</strong>

                    <p>
                        Policy changes and session revocations on this page
                        are illustrative only. Actual authentication and
                        authorization must be enforced by the backend.
                    </p>
                </div>
            </section>

            <section className="adm-panel adm-panel-padding">
                <div className="adm-section-heading">
                    <h2>Authentication and security policy</h2>
                    <p>Configure proposed administrative security preferences.</p>
                </div>

                <form onSubmit={event => {
                    event.preventDefault();

                    const error = administration.saveSecurity(policy);

                    setMessage(
                        error || 'Preview security policy saved.',
                    );
                }}>
                    <div className="adm-security-toggles">
                        {[
                            ['requireMfa', 'Require multifactor authentication'],
                            ['requireReauthentication', 'Require reauthentication for sensitive actions'],
                            ['securityAlerts', 'Enable security event notifications'],
                        ].map(([name, label]) => (
                            <label className="adm-toggle-field" key={name}>
                                <span>{label}</span>

                                <input
                                    type="checkbox"
                                    checked={policy[name]}
                                    onChange={event =>
                                        change(name, event.target.checked)
                                    }
                                />
                            </label>
                        ))}
                    </div>

                    <div className="adm-form-grid">
                        <label>
                            <span>Session timeout (minutes)</span>

                            <input
                                type="number"
                                min={5}
                                max={120}
                                required
                                value={policy.sessionTimeout}
                                onChange={event =>
                                    change('sessionTimeout', event.target.value)
                                }
                            />
                        </label>

                        <label>
                            <span>Maximum failed sign-in attempts</span>

                            <input
                                type="number"
                                min={3}
                                max={10}
                                required
                                value={policy.maximumAttempts}
                                onChange={event =>
                                    change('maximumAttempts', event.target.value)
                                }
                            />
                        </label>
                    </div>

                    {message && (
                        <div className="adm-message" role="status">
                            {message}
                        </div>
                    )}

                    <footer className="adm-form-footer">
                        <button
                            type="button"
                            className="adm-secondary"
                            onClick={() => {
                                setPolicy({ ...security });
                                setMessage('');
                            }}
                        >
                            Discard changes
                        </button>

                        <button className="adm-primary" type="submit">
                            <Save size={17} /> Save policy preview
                        </button>
                    </footer>
                </form>
            </section>

            <section className="adm-panel">
                <header className="adm-panel-header">
                    <div>
                        <h2>Session register</h2>
                        <p>Illustrative administrative browser sessions.</p>
                    </div>
                </header>

                <div className="adm-session-list">
                    {sessions.map(session => (
                        <article key={session.id}>
                            <div className="adm-session-icon">
                                <Monitor size={24} />
                            </div>

                            <div className="adm-session-info">
                                <strong>{session.administrator}</strong>
                                <span>{session.device}</span>
                            </div>

                            <span className={`adm-status status-${session.status}`}>
                                {session.status}
                            </span>

                            {session.current ? (
                                <span className="adm-protected-label">
                                    Current preview
                                </span>
                            ) : (
                                <button
                                    className="adm-secondary"
                                    disabled={session.status !== 'active'}
                                    onClick={() => setSelectedSession(session)}
                                >
                                    Revoke preview
                                </button>
                            )}
                        </article>
                    ))}
                </div>
            </section>

            {selectedSession && (
                <AdministrationDialog onClose={() => setSelectedSession(null)}>
                    <div className="adm-record-form">
                        <h2>Revoke illustrative session?</h2>

                        <p>{selectedSession.administrator}</p>

                        <div className="adm-notice">
                            This action will not terminate any actual
                            authenticated session.
                        </div>

                        <footer className="adm-form-footer">
                            <button
                                className="adm-secondary"
                                onClick={() => setSelectedSession(null)}
                            >
                                Cancel
                            </button>

                            <button
                                className="adm-danger"
                                onClick={() => {
                                    const error = administration.revokeSession(
                                        selectedSession.id,
                                    );

                                    setMessage(
                                        error || 'Preview session revoked.',
                                    );

                                    setSelectedSession(null);
                                }}
                            >
                                Revoke preview
                            </button>
                        </footer>
                    </div>
                </AdministrationDialog>
            )}
        </>
    );
}