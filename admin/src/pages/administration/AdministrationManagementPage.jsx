import {
    Users,
    ShieldCheck,
    KeyRound,
    Lock,
    FileText,
    Settings,
    Plug,
    Server,
} from 'lucide-react';

import { useAdministrationPreview } from
    '../../hooks/useAdministrationPreview.js';

import { administrationModules } from
    '../../features/administration/administration.constants.js';

import AdministrationAccounts, {
    AdministrationPermissions,
} from './AdministrationAccounts.jsx';

import AdministrationSecurity from './AdministrationSecurity.jsx';
import AdministrationAudit from './AdministrationAudit.jsx';
import AdministrationSettings from './AdministrationSettings.jsx';
import AdministrationIntegrations from './AdministrationIntegrations.jsx';
import AdministrationSystem from './AdministrationSystem.jsx';

import './AdministrationManagementPage.css';

const icons = {
    administrators: Users,
    roles: ShieldCheck,
    permissions: KeyRound,
    security: Lock,
    audit: FileText,
    settings: Settings,
    integrations: Plug,
    system: Server,
};

export default function AdministrationManagementPage({ type }) {
    const administration = useAdministrationPreview();

    if (!administration.enabled || !administration.state) {
        return <p>Administration preview is unavailable.</p>;
    }

    const config = administrationModules[type];
    const Icon = icons[type];

    if (!config || !Icon) {
        return <p>Administration module unavailable.</p>;
    }

    let workspace;

    switch (type) {
        case 'administrators':
        case 'roles':
            workspace = <AdministrationAccounts key={type} type={type} />;
            break;

        case 'permissions':
            workspace = <AdministrationPermissions />;
            break;

        case 'security':
            workspace = <AdministrationSecurity />;
            break;

        case 'audit':
            workspace = <AdministrationAudit />;
            break;

        case 'settings':
            workspace = <AdministrationSettings />;
            break;

        case 'integrations':
            workspace = <AdministrationIntegrations />;
            break;

        case 'system':
            workspace = <AdministrationSystem />;
            break;

        default:
            workspace = null;
    }

    return (
        <div className="adm-workspace">
            <section className="adm-hero">
                <div className="adm-hero-copy">
                    <span className="adm-eyebrow">
                        ECCOMIIMOS administration
                    </span>

                    <h1>{config.title}</h1>
                    <p>{config.description}</p>

                    <span className="adm-hero-label">
                        <ShieldCheck size={15} />
                        Development workspace
                    </span>
                </div>

                <div className="adm-hero-art" aria-hidden="true">
                    <Icon size={95} strokeWidth={0.8} />
                </div>
            </section>

            <div className="adm-notice">
                Temporary development preview. No real credentials,
                permissions, sessions, settings or external services
                are modified.
            </div>

            {workspace}
        </div>
    );
}