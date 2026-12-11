import { useCustomerAuth as useDashboardAuth } from '../../hooks/useCustomerAuth.js';

import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';

import {
    Activity,
    RefreshCw,
    ShieldCheck,
    LogOut,
    CalendarDays,
    FileText,
    Wallet,
    AlertCircle,
} from 'lucide-react';

import VerifiedWorkspace from '../auth/VerifiedWorkspace.jsx';

import {
    dashboardAllowed,
    dashboardSessionKey,
    formatExactMoney,
} from './dashboard.contract.mjs';

import {
    dashboardEnabled,
    dashboardActorType,
    dashboardRoot,
    readDashboard,
} from './dashboard.transport.js';

import './VerifiedDashboard.css';

const labels = Object.freeze({
    properties: 'Properties',
    clients: 'Customers',
    projects: 'Projects',
    construction: 'Construction requests',
    enquiries: 'Enquiries',
    leads: 'Leads',
    appointments: 'Appointments',
    quotations: 'Quotations',
    invoices: 'Invoices',
    payments: 'Payments',
    documents: 'Documents',
    blog: 'Articles',
    pages: 'Pages',
});

function humanize(value) {
    return String(value)
        .replace(/_/g, ' ')
        .replace(/^\w/, letter => letter.toUpperCase());
}

function displayDate(value) {
    const date = new Date(value);

    if (!Number.isFinite(date.getTime())) {
        return value;
    }

    return new Intl.DateTimeFormat('en-KE', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Africa/Nairobi',
    }).format(date);
}

function CounterGrid({ counters }) {
    const entries = Object.entries(counters);

    if (!entries.length) {
        return (
            <p className="edash__empty">
                No business statistics are available for this account.
            </p>
        );
    }

    return (
        <div className="edash__metrics">
            {entries.map(([resource, summary]) => (
                <article
                    key={resource}
                    className="edash__metric"
                >
                    <span>{labels[resource]}</span>

                    <strong>
                        {summary.total.toLocaleString('en-KE')}
                    </strong>

                    {Object.entries(summary.byStatus).length > 0 && (
                        <div className="edash__statuses">
                            {Object.entries(summary.byStatus).map(
                                ([status, total]) => (
                                    <span key={status}>
                                        {humanize(status)}: {total}
                                    </span>
                                ),
                            )}
                        </div>
                    )}
                </article>
            ))}
        </div>
    );
}

function FinancialSummary({ finance }) {
    if (!Object.keys(finance).length) {
        return null;
    }

    return (
        <section className="edash__section">
            <h2>
                <Wallet size={20} />
                Financial overview
            </h2>

            <div className="edash__financial">
                {finance.invoices?.map(item => (
                    <article
                        key={`invoice-${item.currency}`}
                        className="edash__panel"
                    >
                        <h3>Invoices — {item.currency}</h3>

                        <dl>
                            <dt>Invoices</dt>
                            <dd>{item.invoiceCount}</dd>

                            <dt>Invoiced amount</dt>
                            <dd>
                                {formatExactMoney(
                                    item.currency,
                                    item.invoicedAmount,
                                )}
                            </dd>

                            <dt>Paid amount</dt>
                            <dd>
                                {formatExactMoney(
                                    item.currency,
                                    item.paidAmount,
                                )}
                            </dd>

                            <dt>Outstanding amount</dt>
                            <dd>
                                {formatExactMoney(
                                    item.currency,
                                    item.outstandingAmount,
                                )}
                            </dd>
                        </dl>
                    </article>
                ))}

                {finance.payments?.map(item => (
                    <article
                        key={`payment-${item.currency}`}
                        className="edash__panel"
                    >
                        <h3>Completed payments — {item.currency}</h3>

                        <dl>
                            <dt>Payments</dt>
                            <dd>{item.paymentCount}</dd>

                            <dt>Recorded amount</dt>
                            <dd>
                                {formatExactMoney(
                                    item.currency,
                                    item.recordedAmount,
                                )}
                            </dd>
                        </dl>
                    </article>
                ))}
            </div>

            {Object.values(finance).every(
                entries => entries.length === 0,
            ) && (
                <p className="edash__empty">
                    No financial records are available.
                </p>
            )}
        </section>
    );
}

function RecentActivity({ recent }) {
    const entries = Object.entries(recent);

    if (!entries.length) {
        return null;
    }

    return (
        <section className="edash__section">
            <h2>
                <Activity size={20} />
                Recent activity
            </h2>

            <div className="edash__activity">
                {entries.map(([resource, items]) => (
                    <article
                        key={resource}
                        className="edash__panel"
                    >
                        <h3>
                            {resource === 'appointments'
                                ? <CalendarDays size={18} />
                                : <FileText size={18} />}

                            {resource === 'appointments'
                                ? 'Upcoming appointments'
                                : labels[resource]}
                        </h3>

                        {!items.length ? (
                            <p className="edash__empty">
                                No records available.
                            </p>
                        ) : (
                            <ul className="edash__records">
                                {items.map(item => (
                                    <li key={item.publicId}>
                                        <strong>
                                            {item.title ||
                                             item.subject ||
                                             item.reference ||
                                             'Record'}
                                        </strong>

                                        {item.reference &&
                                         (item.title || item.subject) && (
                                            <small>{item.reference}</small>
                                        )}

                                        {item.status && (
                                            <span>
                                                {humanize(item.status)}
                                            </span>
                                        )}

                                        {item.startsAt && (
                                            <small>
                                                {displayDate(item.startsAt)}
                                            </small>
                                        )}

                                        {item.documentType && (
                                            <small>
                                                {humanize(item.documentType)}
                                            </small>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </article>
                ))}
            </div>
        </section>
    );
}

function DashboardContent({ auth, sessionKey }) {
    const session = auth.session;

    const [revision, setRevision] = useState(0);

    const [state, setState] = useState({
        key: null,
        revision: null,
        status: 'loading',
        data: null,
    });

    const [logoutPending, setLogoutPending] = useState(false);
    const [logoutError, setLogoutError] = useState(false);

    const enabled = dashboardEnabled();

    useEffect(() => {
        if (!enabled || !sessionKey) {
            return undefined;
        }

        const controller = new AbortController();
        let active = true;

        setState({
            key: sessionKey,
            revision,
            status: 'loading',
            data: null,
        });

        readDashboard(session, controller.signal)
            .then(data => {
                if (!active || controller.signal.aborted) {
                    return;
                }

                setState({
                    key: sessionKey,
                    revision,
                    status: 'ready',
                    data,
                });
            })
            .catch(() => {
                if (!active || controller.signal.aborted) {
                    return;
                }

                setState({
                    key: sessionKey,
                    revision,
                    status: 'error',
                    data: null,
                });
            });

        return () => {
            active = false;
            controller.abort();
        };
    }, [sessionKey, revision, enabled]);

    const current =
        state.key === sessionKey &&
        state.revision === revision
            ? state
            : { status: 'loading', data: null };

    async function signOut() {
        setLogoutPending(true);
        setLogoutError(false);

        try {
            const result = await auth.signOut();

            if (
                result === false ||
                result?.ok === false ||
                result?.success === false
            ) {
                setLogoutError(true);
            }
        } catch {
            setLogoutError(true);
        } finally {
            setLogoutPending(false);
        }
    }

    return (
        <main className="edash">
            <header className="edash__header">
                <div>
                    <span className="edash__verified">
                        <ShieldCheck size={17} />
                        Protected workspace
                    </span>

                    <h1>
                        {dashboardActorType === 'admin'
                            ? 'Administration dashboard'
                            : 'My account dashboard'}
                    </h1>

                    <p>
                        Your authorized information, in one place.
                    </p>
                </div>

                <div className="edash__actions">
                    <button
                        type="button"
                        disabled={
                            !enabled ||
                            current.status === 'loading' ||
                            logoutPending
                        }
                        onClick={() => setRevision(value => value + 1)}
                    >
                        <RefreshCw size={16} />
                        Refresh
                    </button>

                    <button
                        type="button"
                        disabled={logoutPending}
                        onClick={signOut}
                    >
                        <LogOut size={16} />
                        {logoutPending ? 'Signing out...' : 'Sign out'}
                    </button>
                </div>
            </header>

            {logoutError && (
                <p className="edash__notice" role="alert">
                    Sign-out could not be confirmed. Please try again.
                </p>
            )}

            {!enabled ? (
                <div className="edash__notice" role="status">
                    Dashboard integration has not been activated.
                    No business records have been requested.
                </div>
            ) : current.status === 'loading' ? (
                <div
                    className="edash__notice"
                    role="status"
                    aria-live="polite"
                >
                    Loading your dashboard...
                </div>
            ) : current.status === 'error' ? (
                <div className="edash__notice" role="alert">
                    <AlertCircle size={20} />

                    <p>
                        Your dashboard could not be loaded.
                        Please try refreshing.
                    </p>
                </div>
            ) : (
                <>
                    <section className="edash__section">
                        <h2>Overview</h2>

                        <CounterGrid
                            counters={current.data.counters}
                        />
                    </section>

                    <FinancialSummary finance={current.data.finance} />

                    <RecentActivity recent={current.data.recent} />

                    <footer className="edash__footer">
                        Last refreshed:{' '}
                        {displayDate(current.data.generatedAt)}
                    </footer>
                </>
            )}
        </main>
    );
}

export default function VerifiedDashboardEntry(props) {
    const auth = useDashboardAuth();
    const { pathname } = useLocation();

    const path = pathname.replace(/\/+$/, '') || '/';

    if (path !== dashboardRoot) {
        return <VerifiedWorkspace {...props} />;
    }

    if (
        auth.authenticationEnabled !== true ||
        !dashboardAllowed(auth.session, dashboardActorType)
    ) {
        return <VerifiedWorkspace {...props} />;
    }

    const key = dashboardSessionKey(
        auth.session,
        dashboardActorType,
    );

    return (
        <DashboardContent
            key={key}
            sessionKey={key}
            auth={auth}
        />
    );
}