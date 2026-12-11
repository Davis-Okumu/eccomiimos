import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import {
    Activity,
    ArrowDownLeft,
    ArrowRight,
    ArrowUpRight,
    AlertTriangle,
    CheckCircle2,
    Clock3,
    CreditCard,
    FileText,
    Landmark,
    LockKeyhole,
    RefreshCw,
    Search,
    ShieldCheck,
    Smartphone,
    Wallet,
    X,
} from 'lucide-react';

import { useAuth } from '../../hooks/useAuth.js';

import {
    createAdministratorPaymentTransport,
} from '../../features/payments/admin-payment.transport.js';

import {
    paymentSessionScope,
    loadAdminPaymentWorkspace,
} from '../../features/payments/payment-workspace.read.js';

import ReadPaymentWorkspace
    from '../../features/payments/ReadPaymentWorkspace.jsx';
import { appConfig } from '../../config/app.config.js';

import FinanceManagementPage from './FinanceManagementPage.jsx';

import {
    paymentStates,
    stateLabels,
    formatMinor,
    formatPaymentDate,
    paymentSummary,
    filterPayments,
    normalizeReadiness,
} from '../../features/payments/admin-payment.utils.js';

import './PaymentOperationsPage.css';

const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'transactions', label: 'Online transactions' },
    { id: 'reconciliation', label: 'Reconciliation' },
    { id: 'providers', label: 'Payment providers' },
    { id: 'records', label: 'Financial records' },
    { id: 'refunds', label: 'Refunds' },
];

const demoPayments = Object.freeze([
    {
        publicId: 'preview-001',
        reference: 'DEMO-PAY-001',
        invoice: 'DEMO-INV-101',
        customer: 'Example customer A',
        method: 'card',
        providerReference: 'DEMO-CARD-001',
        amountMinor: 15000000,
        status: 'verified',
        createdAt: '2026-11-25T08:30:00Z',
    },
    {
        publicId: 'preview-002',
        reference: 'DEMO-PAY-002',
        invoice: 'DEMO-INV-102',
        customer: 'Example customer B',
        method: 'mpesa',
        providerReference: 'DEMO-MPESA-002',
        amountMinor: 7500000,
        status: 'pending',
        createdAt: '2026-11-26T10:15:00Z',
    },
    {
        publicId: 'preview-003',
        reference: 'DEMO-PAY-003',
        invoice: 'DEMO-INV-103',
        customer: 'Example customer C',
        method: 'card',
        providerReference: 'DEMO-CARD-003',
        amountMinor: 25000000,
        status: 'review_required',
        reviewReason: 'Illustrative amount discrepancy',
        createdAt: '2026-11-27T09:00:00Z',
    },
    {
        publicId: 'preview-004',
        reference: 'DEMO-PAY-004',
        invoice: 'DEMO-INV-104',
        customer: 'Example customer D',
        method: 'mpesa',
        providerReference: null,
        amountMinor: 3500000,
        status: 'uncertain',
        reviewReason: 'Illustrative provider verification pending',
        createdAt: '2026-11-28T12:00:00Z',
    },
    {
        publicId: 'preview-005',
        reference: 'DEMO-PAY-005',
        invoice: 'DEMO-INV-105',
        customer: 'Example customer E',
        method: 'card',
        providerReference: 'DEMO-CARD-005',
        amountMinor: 5000000,
        status: 'failed',
        createdAt: '2026-11-29T11:00:00Z',
    },
]);

function Status({ status }) {
    return (
        <span className={`epo-status epo-status--${status}`}>
            <span />
            {stateLabels[status] || 'Unknown'}
        </span>
    );
}

function Metric({ icon: Icon, label, value, description, tone }) {
    return (
        <article className="epo-metric">
            <div className={`epo-metric-icon epo-tone-${tone}`}>
                <Icon size={21} />
            </div>
            <span>{label}</span>
            <strong>{value}</strong>
            <small>{description}</small>
        </article>
    );
}

function Empty({ title, description }) {
    return (
        <div className="epo-empty">
            <FileText size={30} />
            <h3>{title}</h3>
            <p>{description}</p>
        </div>
    );
}

function PaymentTable({ records, onSelect }) {
    if (!records.length) {
        return (
            <Empty
                title="No matching transactions"
                description="Change the filters to view other records."
            />
        );
    }

    return (
        <div className="epo-table-scroll">
            <table className="epo-table">
                <thead>
                    <tr>
                        <th>Transaction</th>
                        <th>Customer / invoice</th>
                        <th>Method</th>
                        <th>Amount</th>
                        <th>Status</th>
                        <th>Created</th>
                        <th>Details</th>
                    </tr>
                </thead>
                <tbody>
                    {records.map(record => (
                        <tr key={record.publicId}>
                            <td>
                                <strong>{record.reference}</strong>
                                <small>
                                    {record.providerReference || 'No provider reference'}
                                </small>
                            </td>
                            <td>
                                {record.customer}
                                <small>{record.invoice}</small>
                            </td>
                            <td>
                                <span className="epo-method">
                                    {record.method === 'mpesa'
                                        ? <Smartphone size={16} />
                                        : <CreditCard size={16} />}
                                    {record.method === 'mpesa' ? 'M-Pesa' : 'Card'}
                                </span>
                            </td>
                            <td className="epo-amount">
                                {formatMinor(record.amountMinor)}
                            </td>
                            <td><Status status={record.status} /></td>
                            <td>{formatPaymentDate(record.createdAt)}</td>
                            <td>
                                <button
                                    type="button"
                                    className="epo-icon-button"
                                    aria-label={`View ${record.reference}`}
                                    onClick={() => onSelect(record)}
                                >
                                    <ArrowUpRight size={18} />
                                </button>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function TransactionDetails({ record, onClose }) {
    return (
        <section
            className="epo-details"
            aria-label="Selected transaction details"
        >
            <header>
                <div>
                    <span>Illustrative transaction</span>
                    <h3>{record.reference}</h3>
                </div>
                <button
                    type="button"
                    className="epo-icon-button"
                    aria-label="Close transaction details"
                    onClick={onClose}
                >
                    <X size={20} />
                </button>
            </header>

            <div className="epo-detail-amount">
                <span>Transaction amount</span>
                <strong>{formatMinor(record.amountMinor)}</strong>
                <Status status={record.status} />
            </div>

            <dl>
                {[
                    ['Customer', record.customer],
                    ['Invoice', record.invoice],
                    ['Method', record.method === 'mpesa' ? 'M-Pesa' : 'Card'],
                    ['Provider reference', record.providerReference || 'Unavailable'],
                    ['Created', formatPaymentDate(record.createdAt)],
                    ['Review reason', record.reviewReason || 'None recorded'],
                ].map(([label, value]) => (
                    <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                    </div>
                ))}
            </dl>

            <div className="epo-notice">
                <LockKeyhole size={18} />
                <span>
                    Provider verification, actual receipts and financial
                    adjustments require authenticated backend integration.
                </span>
            </div>
        </section>
    );
}

function ProviderPanel({ readiness }) {
    const capabilities = [
        ['Transaction persistence', readiness.persistenceConnected],
        ['Financial settlement', readiness.settlementConnected],
        ['Webhook processing', readiness.webhookRoutesConnected],
        ['Background reconciliation', readiness.reconciliationConnected],
        ['Provider refunds', readiness.refundsConnected],
    ];

    return (
        <>
            <div className="epo-provider-grid">
                {readiness.methods.map(method => {
                    const Icon = method.code === 'mpesa'
                        ? Smartphone
                        : CreditCard;

                    return (
                        <article className="epo-provider" key={method.code}>
                            <div className="epo-provider-top">
                                <div className="epo-provider-icon">
                                    <Icon size={27} />
                                </div>
                                <span className="epo-status epo-status--pending">
                                    <span /> Not connected
                                </span>
                            </div>

                            <h3>{method.name}</h3>
                            <p>{method.provider}</p>

                            <dl>
                                <div>
                                    <dt>Configuration</dt>
                                    <dd>Not verified</dd>
                                </div>
                                <div>
                                    <dt>Availability</dt>
                                    <dd>Disabled</dd>
                                </div>
                                <div>
                                    <dt>Currency</dt>
                                    <dd>KES</dd>
                                </div>
                            </dl>

                            <div className="epo-provider-note">
                                <ShieldCheck size={17} />
                                Credentials are managed on the server.
                            </div>
                        </article>
                    );
                })}
            </div>

            <section className="epo-panel">
                <div className="epo-panel-heading">
                    <div>
                        <h3>Integration readiness</h3>
                        <p>Backend operational capabilities</p>
                    </div>
                    <Activity size={22} />
                </div>

                {capabilities.map(([label, connected]) => (
                    <div className="epo-health-row" key={label}>
                        <span>{label}</span>
                        <span className="epo-health-status">
                            {connected ? 'Connected' : 'Not verified'}
                        </span>
                    </div>
                ))}
            </section>
        </>
    );
}

function AuthenticatedAdminPayments({ session, scope }) {
    const api = useMemo(
        () => createAdministratorPaymentTransport({
            getSession: () => session,
        }),
        [session],
    );

    return (
        <ReadPaymentWorkspace
            api={api}
            scope={scope}
            load={loadAdminPaymentWorkspace}
            prefix="epo"
        />
    );
}

export default function PaymentOperationsPage({
    initialTab = 'overview',
}) {
    const session = useAuth();

    const scope = paymentSessionScope(
        session,
        'administrator',
    );

    const connected =
        appConfig.liveAuthentication === true &&
        appConfig.liveApiEnabled === true &&
        Boolean(scope);

    if (connected) {
        return (
            <AuthenticatedAdminPayments
                key={scope}
                session={session}
                scope={scope}
            />
        );
    }

    return (
        <PreviewPaymentOperations
            initialTab={initialTab}
            previewAllowed={
                appConfig.isDevelopment &&
                appConfig.previewEnabled &&
                session.previewActive === true &&
                session.isAuthenticated !== true
            }
        />
    );
}

function PreviewPaymentOperations({
    initialTab,
    previewAllowed,
}) {
    const enabled = previewAllowed;

    const [tab, setTab] = useState(initialTab);
    const [search, setSearch] = useState('');
    const [method, setMethod] = useState('');
    const [status, setStatus] = useState('');
    const [selected, setSelected] = useState(null);

    const records = enabled ? demoPayments : [];

    const summary = useMemo(
        () => paymentSummary(records),
        [records]
    );

    const filtered = useMemo(
        () => filterPayments(records, {
            search,
            method,
            status,
            reviewOnly: tab === 'reconciliation',
        }),
        [records, search, method, status, tab]
    );

    const readiness = normalizeReadiness(null);

    function changeTab(value) {
        setTab(value);
        setSearch('');
        setMethod('');
        setStatus('');
        setSelected(null);
    }

    if (!enabled) {
        return (
            <div className="epo-workspace">
                <Empty
                    title="Payment operations unavailable"
                    description="Authenticated financial access has not been connected."
                />
            </div>
        );
    }

    return (
        <div className="epo-workspace">
            <header className="epo-hero">
                <div className="epo-hero-content">
                    <span className="epo-eyebrow">
                        <Landmark size={16} /> Financial operations
                    </span>

                    <h1>Payments &amp; refunds</h1>

                    <p>
                        Monitor transactions, review discrepancies and
                        manage financial records across your business.
                    </p>

                    <span className="epo-preview-label">
                        Development preview
                    </span>
                </div>

                <div className="epo-hero-actions">
                    <Link to="/invoices">
                        <FileText size={17} /> View invoices
                    </Link>

                    <button
                        type="button"
                        onClick={() => changeTab('records')}
                    >
                        Financial records <ArrowRight size={17} />
                    </button>
                </div>
            </header>

            <div className="epo-notice">
                <ShieldCheck size={20} />
                <span>
                    Online transaction figures are illustrative.
                    No real payments, provider credentials or customer
                    financial records are being accessed.
                </span>
            </div>

            <nav className="epo-tabs" aria-label="Payment operations">
                {tabs.map(item => (
                    <button
                        key={item.id}
                        type="button"
                        aria-pressed={tab === item.id}
                        className={tab === item.id ? 'is-active' : ''}
                        onClick={() => changeTab(item.id)}
                    >
                        {item.label}
                        {item.id === 'reconciliation' && (
                            <span>{summary.review}</span>
                        )}
                    </button>
                ))}
            </nav>

            {tab === 'overview' && (
                <>
                    <div className="epo-metrics">
                        <Metric
                            icon={Wallet}
                            label="Verified payment value"
                            value={formatMinor(summary.verifiedMinor)}
                            description="Illustrative gross payments"
                            tone="green"
                        />
                        <Metric
                            icon={CheckCircle2}
                            label="Verified transactions"
                            value={summary.verified}
                            description="Illustrative successful payments"
                            tone="green"
                        />
                        <Metric
                            icon={Clock3}
                            label="Pending transactions"
                            value={summary.pending}
                            description="Awaiting processing"
                            tone="gold"
                        />
                        <Metric
                            icon={AlertTriangle}
                            label="Needs review"
                            value={summary.review}
                            description={`${summary.failed} failed transaction(s)`}
                            tone="red"
                        />
                    </div>

                    <div className="epo-overview-grid">
                        <section className="epo-panel">
                            <div className="epo-panel-heading">
                                <div>
                                    <h3>Transaction distribution</h3>
                                    <p>Illustrative payment lifecycle</p>
                                </div>
                                <Activity size={22} />
                            </div>

                            {[
                                ['Verified', summary.verified, 'green'],
                                ['Pending', summary.pending, 'gold'],
                                ['Needs review', summary.review, 'orange'],
                                ['Failed', summary.failed, 'red'],
                            ].map(([label, count, tone]) => (
                                <div className="epo-distribution" key={label}>
                                    <div>
                                        <span>{label}</span>
                                        <strong>{count}</strong>
                                    </div>
                                    <div className="epo-progress">
                                        <span
                                            className={`epo-bar-${tone}`}
                                            style={{
                                                width: `${summary.count
                                                    ? count / summary.count * 100
                                                    : 0}%`,
                                            }}
                                        />
                                    </div>
                                </div>
                            ))}
                        </section>

                        <section className="epo-panel">
                            <div className="epo-panel-heading">
                                <div>
                                    <h3>Operational attention</h3>
                                    <p>Integration and review priorities</p>
                                </div>
                                <ShieldCheck size={22} />
                            </div>

                            <button
                                className="epo-action-row"
                                onClick={() => changeTab('reconciliation')}
                            >
                                <AlertTriangle size={20} />
                                <span>
                                    <strong>Review queue</strong>
                                    <small>{summary.review} illustrative cases</small>
                                </span>
                                <ArrowRight size={17} />
                            </button>

                            <button
                                className="epo-action-row"
                                onClick={() => changeTab('providers')}
                            >
                                <CreditCard size={20} />
                                <span>
                                    <strong>Provider readiness</strong>
                                    <small>Live processing disabled</small>
                                </span>
                                <ArrowRight size={17} />
                            </button>

                            <button
                                className="epo-action-row"
                                onClick={() => changeTab('refunds')}
                            >
                                <ArrowDownLeft size={20} />
                                <span>
                                    <strong>Refund management</strong>
                                    <small>Existing financial workspace</small>
                                </span>
                                <ArrowRight size={17} />
                            </button>
                        </section>
                    </div>

                    <section className="epo-panel">
                        <div className="epo-panel-heading">
                            <div>
                                <h3>Recent online transactions</h3>
                                <p>Illustrative transaction records</p>
                            </div>
                            <button
                                className="epo-secondary"
                                onClick={() => changeTab('transactions')}
                            >
                                View all <ArrowRight size={16} />
                            </button>
                        </div>

                        <PaymentTable records={records} onSelect={setSelected} />
                    </section>
                </>
            )}

            {['transactions', 'reconciliation'].includes(tab) && (
                <section className="epo-panel">
                    <div className="epo-panel-heading">
                        <div>
                            <h3>
                                {tab === 'reconciliation'
                                    ? 'Reconciliation review queue'
                                    : 'Online payment transactions'}
                            </h3>
                            <p>
                                {tab === 'reconciliation'
                                    ? 'Uncertain and review-required transactions'
                                    : 'Search and inspect illustrative transactions'}
                            </p>
                        </div>

                        <button
                            className="epo-secondary"
                            onClick={() => {
                                setSearch('');
                                setMethod('');
                                setStatus('');
                            }}
                        >
                            <RefreshCw size={16} /> Reset filters
                        </button>
                    </div>

                    <div className="epo-filters">
                        <label className="epo-search">
                            <Search size={18} />
                            <input
                                aria-label="Search transactions"
                                placeholder="Search reference, invoice or customer"
                                value={search}
                                onChange={event => setSearch(event.target.value)}
                            />
                        </label>

                        <select
                            aria-label="Payment method"
                            value={method}
                            onChange={event => setMethod(event.target.value)}
                        >
                            <option value="">All methods</option>
                            <option value="mpesa">M-Pesa</option>
                            <option value="card">Card</option>
                        </select>

                        <select
                            aria-label="Payment status"
                            value={status}
                            onChange={event => setStatus(event.target.value)}
                        >
                            <option value="">All statuses</option>
                            {paymentStates
                                .filter(value =>
                                    tab !== 'reconciliation' ||
                                    ['uncertain', 'review_required'].includes(value)
                                )
                                .map(value => (
                                    <option key={value} value={value}>
                                        {stateLabels[value]}
                                    </option>
                                ))}
                        </select>
                    </div>

                    <PaymentTable records={filtered} onSelect={setSelected} />

                    <div className="epo-table-footer">
                        Showing {filtered.length} of {records.length} illustrative records
                    </div>
                </section>
            )}

            {tab === 'providers' && (
                <ProviderPanel readiness={readiness} />
            )}

            {tab === 'records' && (
                <FinanceManagementPage key="payments" type="payments" />
            )}

            {tab === 'refunds' && (
                <>
                    <div className="epo-notice">
                        <LockKeyhole size={19} />
                        <span>
                            Refund records below are development previews.
                            No provider refund or transfer will be executed.
                        </span>
                    </div>

                    <FinanceManagementPage key="refunds" type="refunds" />
                </>
            )}

            {selected && (
                <TransactionDetails
                    record={selected}
                    onClose={() => setSelected(null)}
                />
            )}
        </div>
    );
}