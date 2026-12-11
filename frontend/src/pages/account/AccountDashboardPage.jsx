import { Link } from 'react-router-dom';
import {
    Heart,
    CalendarDays,
    Building2,
    ClipboardList,
    ArrowUpRight,
    Search,
    HardHat,
    MessageSquare,
} from 'lucide-react';

import AccountSection from '../../components/account/AccountSection.jsx';
import PropertyResultCard from '../../components/property/PropertyResultCard.jsx';
import useSavedProperties from '../../hooks/useSavedProperties.js';
import { properties } from '../../data/properties.data.js';
import { usePageTitle } from '../../hooks/usePageTitle.js';

import './AccountDashboardPage.css';

const quickActions = [
    {
        icon: Search,
        title: 'Find a property',
        description: 'Discover residential and commercial opportunities.',
        path: '/properties',
    },
    {
        icon: HardHat,
        title: 'Plan your construction',
        description: 'Explore construction services and project possibilities.',
        path: '/construction',
    },
    {
        icon: MessageSquare,
        title: 'Speak with our team',
        description: 'Find the right channel for your questions.',
        path: '/contact',
    },
];

export default function AccountDashboardPage() {
    usePageTitle('My account');

    const { savedIds } = useSavedProperties();

    const favourites = properties.filter(
        property => savedIds.includes(property.id),
    );

    const metrics = [
        {
            icon: Heart,
            label: 'Saved properties',
            value: savedIds.length,
            path: '/account/favourites',
        },
        {
            icon: CalendarDays,
            label: 'Appointments',
            value: '--',
            path: '/account/appointments',
        },
        {
            icon: Building2,
            label: 'My projects',
            value: '--',
            path: '/account/projects',
        },
        {
            icon: ClipboardList,
            label: 'Quotations',
            value: '--',
            path: '/account/quotations',
        },
    ];

    return (
        <div className="account-dashboard">
            <div className="account-dashboard__welcome">
                <span>YOUR PERSONAL WORKSPACE</span>
                <h2>Welcome to your account.</h2>

                <p>
                    Keep your favourite properties close and
                    discover the next step in your property journey.
                </p>
            </div>

            <div className="account-metrics">
                {metrics.map(metric => {
                    const Icon = metric.icon;

                    return (
                        <Link
                            key={metric.path}
                            to={metric.path}
                            className="account-metric"
                        >
                            <div className="account-metric__top">
                                <Icon size={22} />
                                <ArrowUpRight size={15} />
                            </div>

                            <strong>{metric.value}</strong>
                            <span>{metric.label}</span>
                        </Link>
                    );
                })}
            </div>

            <AccountSection
                title="Your saved properties"
                description="Properties saved in this browser."
                action={
                    <Link
                        className="account-text-link"
                        to="/account/favourites"
                    >
                        View all
                        <ArrowUpRight size={15} />
                    </Link>
                }
            >
                {favourites.length > 0 ? (
                    <div className="account-property-grid">
                        {favourites.slice(0, 2).map(property => (
                            <PropertyResultCard
                                key={property.id}
                                property={property}
                            />
                        ))}
                    </div>
                ) : (
                    <div className="account-dashboard__empty">
                        <Heart size={24} />

                        <p>
                            Start building your collection by
                            saving properties that interest you.
                        </p>

                        <Link to="/properties">
                            Explore properties
                        </Link>
                    </div>
                )}
            </AccountSection>

            <AccountSection
                title="What would you like to do?"
                description="Explore the services available on our website."
            >
                <div className="account-quick-actions">
                    {quickActions.map(action => {
                        const Icon = action.icon;

                        return (
                            <Link key={action.path} to={action.path}>
                                <Icon size={24} />

                                <h3>{action.title}</h3>
                                <p>{action.description}</p>

                                <ArrowUpRight size={17} />
                            </Link>
                        );
                    })}
                </div>
            </AccountSection>

            <p className="account-dashboard__note">
                A dash indicates that private account information
                has not been loaded. It does not indicate a zero
                account balance or an empty account.
            </p>
        </div>
    );
}
