import { Link } from 'react-router-dom';

import {
    House,
    Building2,
    HardHat,
    Users,
    UserPlus,
    Mail,
    CalendarDays,
    ClipboardList,
    ShieldCheck,
    Images,
    ArrowUpRight,
    Receipt,
    Wallet,
    FileText,
    Newspaper,
    Settings,
} from 'lucide-react';

import { useAdminDashboardStatistics } from
    '../../hooks/useAdminDashboardStatistics.js';

import './IntegratedDashboardPage.css';

export default function IntegratedDashboardPage() {
    const statistics = useAdminDashboardStatistics();

    const metrics = [
        {
            label: 'Properties',
            value: statistics.properties,
            detail: `${statistics.publishedProperties} published`,
            path: '/properties',
            icon: House,
        },
        {
            label: 'Construction projects',
            value: statistics.projects,
            detail: `${statistics.ongoingProjects} ongoing`,
            path: '/projects',
            icon: Building2,
        },
        {
            label: 'Construction services',
            value: statistics.services,
            detail: 'Service catalogue',
            path: '/construction-services',
            icon: HardHat,
        },
        {
            label: 'Customers',
            value: statistics.customers,
            detail: 'Customer directory',
            path: '/customers',
            icon: Users,
        },
        {
            label: 'Active leads',
            value: statistics.activeLeads,
            detail: 'Sales opportunities',
            path: '/leads',
            icon: UserPlus,
        },
        {
            label: 'Open enquiries',
            value: statistics.openEnquiries,
            detail: 'Unresolved enquiries',
            path: '/enquiries',
            icon: Mail,
        },
        {
            label: 'Pending appointments',
            value: statistics.pendingAppointments,
            detail: 'Pending or confirmed',
            path: '/appointments',
            icon: CalendarDays,
        },
        {
            label: 'Quotations',
            value: statistics.quotations,
            detail: 'Quotation register',
            path: '/quotations',
            icon: ClipboardList,
        },
        {
            label: 'Media assets',
            value: statistics.media,
            detail: 'Shared media library',
            path: '/media',
            icon: Images,
        },
        {
            label: 'Administrators',
            value: statistics.administrators,
            detail: 'Administration directory',
            path: '/administrators',
            icon: ShieldCheck,
        },
    ];

    const workspaces = [
        {
            title: 'Property sales',
            description: 'Review commercial property transactions.',
            path: '/sales',
            icon: House,
        },
        {
            title: 'Invoices',
            description: 'Manage the invoice register.',
            path: '/invoices',
            icon: Receipt,
        },
        {
            title: 'Payments',
            description: 'Review payment and refund records.',
            path: '/payments',
            icon: Wallet,
        },
        {
            title: 'Documents',
            description: 'Manage business document records.',
            path: '/documents',
            icon: FileText,
        },
        {
            title: 'Website content',
            description: 'Manage articles and public website content.',
            path: '/blog',
            icon: Newspaper,
        },
        {
            title: 'System settings',
            description: 'Review company and regional configuration.',
            path: '/settings',
            icon: Settings,
        },
    ];

    if (!statistics.enabled) {
        return (
            <section className="integrated-dashboard-unavailable">
                <h1>Dashboard unavailable</h1>

                <p>
                    Development preview is disabled.
                    Live business data is not connected.
                </p>
            </section>
        );
    }

    return (
        <main className="integrated-dashboard">
            <section className="integrated-dashboard-hero">
                <div>
                    <span className="integrated-dashboard-eyebrow">
                        ECCOMIIMOS MANAGEMENT CONSOLE
                    </span>

                    <h1>Business overview</h1>

                    <p>
                        Manage properties, construction projects,
                        customer relationships and business operations
                        from one administration workspace.
                    </p>

                    <div className="integrated-dashboard-preview">
                        <ShieldCheck size={16} />
                        Development preview
                    </div>
                </div>

                <div
                    className="integrated-dashboard-architecture"
                    aria-hidden="true"
                >
                    <svg
                        viewBox="0 0 340 250"
                        fill="none"
                    >
                        <g
                            stroke="currentColor"
                            strokeWidth="1.2"
                        >
                            <path d="M20 225H320" />
                            <path d="M45 225V95L135 40V225" />
                            <path d="M135 40L215 90V225" />
                            <path d="M215 225V130L280 90V225" />
                            <path d="M280 90L310 112V225" />

                            {[115, 145, 175, 205].map(y => (
                                <path
                                    key={y}
                                    d={`M45 ${y}H135`}
                                />
                            ))}

                            {[110, 140, 170, 200].map(y => (
                                <path
                                    key={y}
                                    d={`M135 ${y}H215`}
                                />
                            ))}

                            <path d="M75 77V225M105 59V225" />
                            <path d="M160 56V225M185 72V225" />
                            <path d="M245 112V225" />
                            <path d="M215 160H280M215 190H280" />
                            <path d="M15 235H325" />
                        </g>
                    </svg>
                </div>
            </section>

            <section className="integrated-dashboard-notice">
                <ShieldCheck size={19} />

                <p>
                    Statistics reflect current temporary preview
                    records. They are not live business or financial data.
                </p>
            </section>

            <section>
                <header className="integrated-dashboard-section-heading">
                    <div>
                        <h2>Operational overview</h2>
                        <p>Current records across connected preview modules.</p>
                    </div>

                    <span>Preview statistics</span>
                </header>

                <div className="integrated-dashboard-metrics">
                    {metrics.map(metric => {
                        const Icon = metric.icon;

                        return (
                            <Link
                                to={metric.path}
                                className="integrated-dashboard-metric"
                                key={metric.path}
                            >
                                <header>
                                    <span>{metric.label}</span>

                                    <div>
                                        <Icon size={22} />
                                    </div>
                                </header>

                                <strong>{metric.value}</strong>

                                <footer>
                                    <span>{metric.detail}</span>
                                    <ArrowUpRight size={16} />
                                </footer>
                            </Link>
                        );
                    })}
                </div>
            </section>

            <section>
                <header className="integrated-dashboard-section-heading">
                    <div>
                        <h2>Business workspaces</h2>
                        <p>Access commercial and administrative tools.</p>
                    </div>
                </header>

                <div className="integrated-dashboard-workspaces">
                    {workspaces.map(workspace => {
                        const Icon = workspace.icon;

                        return (
                            <Link
                                to={workspace.path}
                                key={workspace.path}
                            >
                                <div className="integrated-workspace-icon">
                                    <Icon size={25} />
                                </div>

                                <div>
                                    <h3>{workspace.title}</h3>
                                    <p>{workspace.description}</p>
                                </div>

                                <ArrowUpRight size={18} />
                            </Link>
                        );
                    })}
                </div>
            </section>

            <section className="integrated-dashboard-readiness">
                <div>
                    <span className="integrated-dashboard-eyebrow">
                        SYSTEM READINESS
                    </span>

                    <h2>Administration implementation</h2>

                    <p>
                        Business workspaces are available for preview.
                        Database connectivity, live authentication and
                        API integration remain pending.
                    </p>
                </div>

                <Link to="/system">
                    View system information
                    <ArrowUpRight size={17} />
                </Link>
            </section>
        </main>
    );
}