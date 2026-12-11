import {
    Server,
    Database,
    ShieldCheck,
    Globe,
    CheckCircle2,
    Clock,
    Code2,
    Monitor,
} from 'lucide-react';

import { appConfig } from '../../config/app.config.js';

import './AdministrationSystem.css';

const capabilities = [
    ['Administration frontend', 'Implemented'],
    ['Property management', 'Implemented'],
    ['Construction management', 'Implemented'],
    ['Customer relations', 'Implemented'],
    ['Financial management', 'Implemented'],
    ['Website content management', 'Implemented'],
    ['Administration settings', 'Implemented'],
    ['Backend API connectivity', 'Deferred'],
    ['Database connectivity', 'Not verified'],
    ['Live authentication', 'Disabled'],
    ['Backend permission enforcement', 'Not connected'],
    ['External service connectivity', 'Not verified'],
    ['Production deployment', 'Pending'],
];

export default function AdministrationSystem() {
    return (
        <>
            <section className="adm-system-grid">
                {[
                    ['Application', appConfig.name || 'ECCOMIIMOS', Monitor],
                    ['Environment', appConfig.isDevelopment ? 'Development' : 'Production', Code2],
                    ['Backend connection', 'Not connected', Server],
                    ['Database status', 'Not verified', Database],
                ].map(([label, value, Icon]) => (
                    <article key={label}>
                        <Icon size={26} />
                        <span>{label}</span>
                        <strong>{value}</strong>
                    </article>
                ))}
            </section>

            <section className="adm-panel adm-panel-padding">
                <div className="adm-section-heading">
                    <h2>Application capability register</h2>

                    <p>
                        Implementation status, not a live infrastructure
                        health check.
                    </p>
                </div>

                <div className="adm-capability-list">
                    {capabilities.map(([label, status]) => (
                        <article key={label}>
                            <div>
                                {status === 'Implemented'
                                    ? <CheckCircle2 size={19} />
                                    : <Clock size={19} />}

                                <span>{label}</span>
                            </div>

                            <span className={
                                `adm-status ${status === 'Implemented'
                                    ? 'status-active'
                                    : 'status-invited'}`
                            }>
                                {status}
                            </span>
                        </article>
                    ))}
                </div>
            </section>

            <section className="adm-system-notes">
                <article>
                    <ShieldCheck size={25} />
                    <h3>Security boundary</h3>

                    <p>
                        Frontend preview permissions are not an authorization
                        mechanism. The backend must independently authorize
                        every protected operation.
                    </p>
                </article>

                <article>
                    <Globe size={25} />
                    <h3>Production readiness</h3>

                    <p>
                        Deployment requires database setup, API integration,
                        authentication, functional testing and operational
                        configuration.
                    </p>
                </article>
            </section>
        </>
    );
}