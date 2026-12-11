import { useEffect, useRef, useState } from 'react';

import {
    Receipt, Wallet, Building2, FileText,
    RotateCcw, Plus, Search, Eye, Pencil,
    Trash2, ChevronLeft, ChevronRight,
    TrendingUp, CircleDollarSign, X,
} from 'lucide-react';

import { useFinancePreview } from '../../hooks/useFinancePreview.js';

import {
    financeModules,
} from '../../features/finance/finance.constants.js';

import {
    money,
    invoiceTotal,
    invoiceBalance,
    invoicePaymentStatus,
    financialSummary,
} from '../../features/finance/finance.utils.js';

import {
    isFinanciallyLocked,
} from '../../features/finance/finance.validation.js';

import { matchesSearch } from '../../utils/management.utils.js';

import FinanceRecordForm from '../../components/forms/FinanceRecordForm.jsx';
import FinanceRecordDetails from '../../components/common/FinanceRecordDetails.jsx';

import '../crm/CrmManagementPage.css';
import '../../components/forms/CrmRecordForm.css';
import '../../components/common/CrmRecordDetails.css';
import './FinanceManagementPage.css';

const PAGE_SIZE = 10;

const icons = {
    sales: Building2,
    invoices: Receipt,
    payments: Wallet,
    refunds: RotateCcw,
    documents: FileText,
};

function FinanceDialog({ children, onClose }) {
    const ref = useRef(null);

    useEffect(() => {
        const dialog = ref.current;
        dialog.showModal();

        return () => {
            if (dialog.open) dialog.close();
        };
    }, []);

    return (
        <dialog
            ref={ref}
            className="crm-dialog"
            onCancel={event => {
                event.preventDefault();
                onClose();
            }}
        >
            {children}
        </dialog>
    );
}

export default function FinanceManagementPage({ type }) {
    const finance = useFinancePreview();
    const config = financeModules[type];
    const Icon = icons[type];

    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('');
    const [page, setPage] = useState(1);
    const [editor, setEditor] = useState(null);
    const [details, setDetails] = useState(null);
    const [removal, setRemoval] = useState(null);
    const [message, setMessage] = useState('');

    const items = finance.records[type];
    const summary = financialSummary(finance.records);

    function displayStatus(item) {
        return type === 'invoices'
            ? invoicePaymentStatus(item, finance.records)
            : item.status;
    }

    function customerName(item) {
        let customerId = item.customerId;

        if (type === 'payments') {
            customerId = finance.records.invoices.find(
                invoice => invoice.id === item.invoiceId,
            )?.customerId;
        }

        if (type === 'refunds') {
            const payment = finance.records.payments.find(
                entry => entry.id === item.paymentId,
            );

            customerId = finance.records.invoices.find(
                invoice => invoice.id === payment?.invoiceId,
            )?.customerId;
        }

        return finance.customers.find(
            customer => customer.id === customerId,
        )?.title || 'Not linked';
    }

    function displayAmount(item) {
        if (type === 'documents') return item.category;

        if (type === 'invoices') {
            return money(invoiceTotal(item));
        }

        return money(item.amount);
    }

    const filtered = items.filter(item =>
        (!status || displayStatus(item) === status) &&
        matchesSearch(search, [
            item.title,
            item.reference,
            item.transactionReference,
            item.documentReference,
            item.category,
            customerName(item),
            displayStatus(item),
        ]),
    );

    const pages = Math.max(
        1, Math.ceil(filtered.length / PAGE_SIZE),
    );

    const currentPage = Math.min(page, pages);

    const visible = filtered.slice(
        (currentPage - 1) * PAGE_SIZE,
        currentPage * PAGE_SIZE,
    );

    const statusOptions = type === 'invoices'
        ? [
            'draft', 'unpaid', 'partially-paid',
            'paid', 'overdue', 'cancelled',
        ]
        : config.statuses;

    const stats = type === 'documents'
        ? [
            ['Total documents', items.length],
            ['Available', items.filter(item => item.status === 'available').length],
            ['Drafts', items.filter(item => item.status === 'draft').length],
            ['Archived', items.filter(item => item.status === 'archived').length],
        ]
        : type === 'sales'
            ? [
                ['Total transactions', items.length],
                ['Active agreements', items.filter(item =>
                    ['reserved', 'contracted'].includes(item.status),
                ).length],
                ['Completed sales', items.filter(item =>
                    item.status === 'completed',
                ).length],
                ['Completed sale value', money(items
                    .filter(item => item.status === 'completed')
                    .reduce((total, item) => total + Number(item.amount), 0))],
            ]
            : [
                ['Total invoiced', money(summary.invoiced)],
                ['Net confirmed payments', money(summary.netReceived)],
                ['Outstanding invoices', money(summary.outstanding)],
                ['Completed refunds', money(summary.refunded)],
            ];

    if (!finance.enabled) {
        return <p>Financial preview is unavailable.</p>;
    }

    return (
        <div className="finance-workspace crm-workspace">
            <section className="finance-hero">
                <div className="finance-hero-content">
                    <span className="crm-eyebrow">
                        ECCOMIIMOS commercial operations
                    </span>

                    <h1>{config.title}</h1>
                    <p>{config.description}</p>

                    <button
                        className="crm-hero-button"
                        onClick={() => setEditor({ record: null })}
                    >
                        <Plus size={18} />
                        Create {config.singular.toLowerCase()}
                    </button>
                </div>

                <div className="finance-hero-art" aria-hidden="true">
                    <Icon size={100} strokeWidth={0.8} />
                </div>
            </section>

            <div className="crm-preview-notice">
                Development preview only. Financial records are temporary
                and do not represent actual transactions.
            </div>

            <section className="finance-stat-grid">
                {stats.map(([label, value], index) => (
                    <article key={label}>
                        <div className="finance-stat-top">
                            <span>{label}</span>
                            {index === 0 ? <Receipt size={20} /> :
                                index === 1 ? <TrendingUp size={20} /> :
                                    index === 2 ? <CircleDollarSign size={20} /> :
                                        <RotateCcw size={20} />}
                        </div>
                        <strong>{value}</strong>
                        <small>Illustrative records</small>
                    </article>
                ))}
            </section>

            {message && (
                <div className="crm-message" role="status">
                    {message}
                    <button
                        className="crm-icon-button"
                        onClick={() => setMessage('')}
                        aria-label="Dismiss message"
                    >
                        <X size={16} />
                    </button>
                </div>
            )}

            <section className="crm-panel">
                <header className="crm-panel-heading">
                    <div>
                        <h2>{config.title} register</h2>
                        <p>Review records and commercial relationships.</p>
                    </div>

                    <span className="finance-record-count">
                        {items.length} records
                    </span>
                </header>

                <div className="crm-toolbar">
                    <label className="crm-search">
                        <Search size={18} />

                        <input
                            aria-label="Search financial records"
                            placeholder="Search name, reference or customer..."
                            value={search}
                            onChange={event => {
                                setSearch(event.target.value);
                                setPage(1);
                            }}
                        />
                    </label>

                    <select
                        aria-label="Filter status"
                        value={status}
                        onChange={event => {
                            setStatus(event.target.value);
                            setPage(1);
                        }}
                    >
                        <option value="">All statuses</option>
                        {statusOptions.map(option => (
                            <option key={option} value={option}>
                                {option.replaceAll('-', ' ')}
                            </option>
                        ))}
                    </select>

                    <button
                        className="crm-secondary"
                        onClick={() => {
                            setSearch('');
                            setStatus('');
                            setPage(1);
                        }}
                    >
                        Clear filters
                    </button>
                </div>

                {!visible.length ? (
                    <div className="crm-empty">
                        <Icon size={46} strokeWidth={1.2} />
                        <h3>No matching records</h3>
                        <p>Create a preview record or adjust your filters.</p>
                    </div>
                ) : (
                    <div className="crm-table-wrap">
                        <table className="crm-table finance-table">
                            <thead>
                                <tr>
                                    <th>Record / reference</th>
                                    <th>Customer</th>
                                    <th>{type === 'documents' ? 'Category' : 'Amount'}</th>
                                    {type === 'invoices' && <th>Outstanding</th>}
                                    <th>Status</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>

                            <tbody>
                                {visible.map(item => (
                                    <tr key={item.id}>
                                        <td>
                                            <div className="crm-record-name">
                                                <span className="finance-record-icon">
                                                    <Icon size={19} />
                                                </span>

                                                <div>
                                                    <strong>{item.title}</strong>
                                                    <small>{item.reference}</small>
                                                </div>
                                            </div>
                                        </td>

                                        <td>{customerName(item)}</td>

                                        <td className="finance-amount">
                                            {displayAmount(item)}
                                        </td>

                                        {type === 'invoices' && (
                                            <td className="finance-amount">
                                                {item.status === 'issued'
                                                    ? money(invoiceBalance(
                                                        item, finance.records,
                                                    ).balance)
                                                    : '-'}
                                            </td>
                                        )}

                                        <td>
                                            <span className={`crm-status crm-status--${displayStatus(item)}`}>
                                                {displayStatus(item).replaceAll('-', ' ')}
                                            </span>
                                        </td>

                                        <td>
                                            <div className="crm-actions">
                                                <button
                                                    className="crm-icon-button"
                                                    title="View details"
                                                    aria-label={`View ${item.title}`}
                                                    onClick={() => setDetails(item)}
                                                >
                                                    <Eye size={17} />
                                                </button>

                                                {!isFinanciallyLocked(type, item) && (
                                                    <button
                                                        className="crm-icon-button"
                                                        title="Edit record"
                                                        aria-label={`Edit ${item.title}`}
                                                        onClick={() => setEditor({ record: item })}
                                                    >
                                                        <Pencil size={17} />
                                                    </button>
                                                )}

                                                {item.status === 'draft' && (
                                                    <button
                                                        className="crm-icon-button crm-remove"
                                                        title="Remove draft"
                                                        aria-label={`Remove ${item.title}`}
                                                        onClick={() => setRemoval(item)}
                                                    >
                                                        <Trash2 size={17} />
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                <footer className="crm-pagination">
                    <span>{filtered.length} matching records</span>

                    <div>
                        <button
                            className="crm-icon-button"
                            disabled={currentPage <= 1}
                            aria-label="Previous page"
                            onClick={() => setPage(currentPage - 1)}
                        >
                            <ChevronLeft size={18} />
                        </button>

                        <span>Page {currentPage} of {pages}</span>

                        <button
                            className="crm-icon-button"
                            disabled={currentPage >= pages}
                            aria-label="Next page"
                            onClick={() => setPage(currentPage + 1)}
                        >
                            <ChevronRight size={18} />
                        </button>
                    </div>
                </footer>
            </section>

            {editor && (
                <FinanceDialog onClose={() => setEditor(null)}>
                    <FinanceRecordForm
                        type={type}
                        record={editor.record}
                        onClose={() => setEditor(null)}
                    />
                </FinanceDialog>
            )}

            {details && (
                <FinanceDialog onClose={() => setDetails(null)}>
                    <FinanceRecordDetails
                        type={type}
                        record={details}
                        onClose={() => setDetails(null)}
                        onEdit={() => {
                            setEditor({ record: details });
                            setDetails(null);
                        }}
                    />
                </FinanceDialog>
            )}

            {removal && (
                <FinanceDialog onClose={() => setRemoval(null)}>
                    <div className="crm-details">
                        <h2>Remove draft record?</h2>
                        <p>{removal.title}</p>

                        <p className="crm-muted">
                            Only the temporary preview record will be removed.
                        </p>

                        <div className="crm-confirm-actions">
                            <button
                                className="crm-secondary"
                                onClick={() => setRemoval(null)}
                            >
                                Cancel
                            </button>

                            <button
                                className="crm-danger"
                                onClick={() => {
                                    const error = finance.remove(type, removal.id);
                                    setMessage(error || 'Draft preview record removed.');
                                    setRemoval(null);
                                }}
                            >
                                Remove draft
                            </button>
                        </div>
                    </div>
                </FinanceDialog>
            )}
        </div>
    );
}