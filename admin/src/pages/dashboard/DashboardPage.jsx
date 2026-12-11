import { useEffect } from 'react';
import { Link } from 'react-router-dom';

import {
    House,
    Building2,
    Mail,
    CalendarDays,
    Users,
    Receipt,
    Wallet,
    ClipboardList,
    ArrowRight,
    Plus,
    Images,
    HardHat,
    Activity,
    Clock,
} from 'lucide-react';

import PageHeader from '../../components/common/PageHeader.jsx';
import MetricCard from '../../components/dashboard/MetricCard.jsx';
import EmptyState from '../../components/feedback/EmptyState.jsx';

import './DashboardPage.css';

const metrics = [
    {
        title: 'Active properties',
        icon: House,
        to: '/properties',
    },
    {
        title: 'Ongoing projects',
        icon: Building2,
        to: '/projects',
    },
    {
        title: 'New enquiries',
        icon: Mail,
        to: '/enquiries',
    },
    {
        title: 'Upcoming appointments',
        icon: CalendarDays,
        to: '/appointments',
    },
    {
        title: 'Customers',
        icon: Users,
        to: '/customers',
    },
    {
        title: 'Pending quotations',
        icon: ClipboardList,
        to: '/quotations',
    },
    {
        title: 'Outstanding invoices',
        icon: Receipt,
        to: '/invoices',
    },
    {
        title: 'Recorded payments',
        icon: Wallet,
        to: '/payments',
    },
];

const quickActions = [
    {
        label: 'Manage properties',
        description: 'Listings and availability',
        icon: Plus,
        to: '/properties',
    },
    {
        label: 'Manage construction',
        description: 'Services and requests',
        icon: HardHat,
        to: '/construction-services',
    },
    {
        label: 'Prepare quotations',
        description: 'Customer project estimates',
        icon: ClipboardList,
        to: '/quotations',
    },
    {
        label: 'Manage media',
        description: 'Photography and galleries',
        icon: Images,
        to: '/media',
    },
];

export default function DashboardPage() {
    useEffect(() => {
        document.title = 'Dashboard | ECCOMIIMOS Admin';
    }, []);

    return (
        <div className="admin-dashboard">
            <PageHeader
                eyebrow="Management workspace"
                title="Business overview"
                description="Manage your real estate and construction operations from one place."
            >
                <Link
                    to="/properties"
                    className="admin-button admin-button--primary"
                >
                    <House size={17} />
                    Manage properties
                </Link>
            </PageHeader>

            <section className="admin-dashboard__welcome">
                <div>
                    <span>ECCOMIIMOS</span>
                    <h2>Built around your business.</h2>

                    <p>
                        Property management, construction projects,
                        customer relationships and business records
                        in one organized workspace.
                    </p>
                </div>

                <Building2 size={130} strokeWidth={.6} />
            </section>

            <section
                className="admin-dashboard__metrics"
                aria-label="Business metrics"
            >
                {metrics.map(metric => (
                    <MetricCard
                        key={metric.title}
                        {...metric}
                        description="Awaiting live data"
                    />
                ))}
            </section>

            <div className="admin-dashboard__columns">
                <section className="admin-card">
                    <div className="admin-dashboard__section-heading">
                        <div>
                            <h2>Business activity</h2>
                            <p>Operational performance overview</p>
                        </div>

                        <Activity size={20} />
                    </div>

                    <EmptyState
                        icon={Activity}
                        title="Activity data unavailable"
                        description="Property, project and enquiry activity will appear after backend integration."
                    />
                </section>

                <section className="admin-card">
                    <div className="admin-dashboard__section-heading">
                        <div>
                            <h2>Quick actions</h2>
                            <p>Common management tasks</p>
                        </div>
                    </div>

                    <div className="admin-dashboard__actions">
                        {quickActions.map(action => (
                            <Link
                                key={action.to}
                                to={action.to}
                            >
                                <div className="admin-dashboard__action-icon">
                                    <action.icon size={19} />
                                </div>

                                <div>
                                    <strong>{action.label}</strong>
                                    <small>{action.description}</small>
                                </div>

                                <ArrowRight size={16} />
                            </Link>
                        ))}
                    </div>
                </section>
            </div>

            <div className="admin-dashboard__columns">
                <section className="admin-card">
                    <div className="admin-dashboard__section-heading">
                        <div>
                            <h2>Recent enquiries</h2>
                            <p>Latest customer communications</p>
                        </div>

                        <Link to="/enquiries">View all</Link>
                    </div>

                    <EmptyState
                        icon={Mail}
                        title="Enquiries not connected"
                        description="Live customer enquiries have not been loaded."
                    />
                </section>

                <section className="admin-card">
                    <div className="admin-dashboard__section-heading">
                        <div>
                            <h2>Upcoming appointments</h2>
                            <p>Viewings and consultations</p>
                        </div>

                        <Link to="/appointments">View all</Link>
                    </div>

                    <EmptyState
                        icon={Clock}
                        title="Appointments not connected"
                        description="Scheduled appointments will appear after integration."
                    />
                </section>
            </div>
        </div>
    );
}
