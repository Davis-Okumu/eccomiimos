import { useEffect, useRef, useState } from 'react';

import {
    Users, UserRound, Mail, CalendarDays,
    ClipboardList, Search, Plus, Eye, Pencil,
    Trash2, ChevronLeft, ChevronRight,
    ArrowRight, X, LayoutGrid, List,
} from 'lucide-react';

import { useCrmPreview } from '../../hooks/useCrmPreview.js';
import { crmModules } from '../../features/crm/crm.constants.js';
import { quotationTotals } from '../../features/crm/crm.utils.js';
import {
    matchesSearch,
    formatMoney,
} from '../../utils/management.utils.js';

import CrmRecordForm from '../../components/forms/CrmRecordForm.jsx';
import CrmRecordDetails from '../../components/common/CrmRecordDetails.jsx';

import './CrmManagementPage.css';

const PAGE_SIZE = 10;

const moduleIcons = {
    customers: Users,
    leads: UserRound,
    enquiries: Mail,
    appointments: CalendarDays,
    quotations: ClipboardList,
};

function CrmDialog({ children, onClose }) {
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

export default function CrmManagementPage({ type }) {
    const {
        enabled, records, remove, convertLead,
    } = useCrmPreview();

    const config = crmModules[type];
    const Icon = moduleIcons[type];

    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('');
    const [page, setPage] = useState(1);
    const [view, setView] = useState('table');
    const [editor, setEditor] = useState(null);
    const [details, setDetails] = useState(null);
    const [confirmation, setConfirmation] = useState(null);
    const [message, setMessage] = useState('');

    const items = records[type];

    function customerName(item) {
        return records.customers.find(
            customer => customer.id === item.customerId,
        )?.title || 'Not assigned';
    }

    const filtered = items.filter(item =>
        (!status || item.status === status) &&
        matchesSearch(search, [
            item.title,
            item.reference,
            item.email,
            item.phone,
            item.status,
            item.category,
            customerName(item),
        ]),
    );

    const totalPages = Math.max(
        1, Math.ceil(filtered.length / PAGE_SIZE),
    );

    const currentPage = Math.min(page, totalPages);

    const visible = filtered.slice(
        (currentPage - 1) * PAGE_SIZE,
        currentPage * PAGE_SIZE,
    );

    const openCount = items.filter(item =>
        ['active', 'new', 'pending', 'reviewing',
            'qualified', 'draft', 'prepared'].includes(item.status),
    ).length;

    const completedCount = items.filter(item =>
        ['completed', 'converted', 'resolved',
            'accepted', 'closed'].includes(item.status),
    ).length;

    const stats = [
        ['Total records', items.length],
        ['Active / pending', openCount],
        ['Completed / converted', completedCount],
        [
            type === 'quotations' ? 'Accepted value' : 'Matching results',
            type === 'quotations'
                ? formatMoney(
                    items.filter(item => item.status === 'accepted')
                        .reduce(
                            (total, item) => total + quotationTotals(item).total,
                            0,
                        ),
                )
                : filtered.length,
        ],
    ];

    function secondary(item) {
        if (type === 'customers' || type === 'leads') {
            return item.email || item.phone || 'No contact details';
        }

        return customerName(item);
    }

    function additional(item) {
        if (type === 'quotations') {
            return formatMoney(quotationTotals(item).total);
        }

        if (type === 'appointments') {
            return `${item.date} | ${item.time} EAT`;
        }

        if (type === 'leads') {
            return item.interest || 'General';
        }

        if (type === 'enquiries') {
            return item.priority || 'Normal';
        }

        return item.location || 'Not provided';
    }

    function isLocked(item) {
        return type === 'quotations' &&
            ['accepted', 'declined', 'cancelled'].includes(item.status);
    }

    function actions(item) {
        return (
            <div className="crm-actions">
                <button
                    className="crm-icon-button"
                    aria-label={`View ${item.title}`}
                    title="View details"
                    onClick={() => setDetails(item)}
                >
                    <Eye size={17} />
                </button>

                {!isLocked(item) && (
                    <button
                        className="crm-icon-button"
                        aria-label={`Edit ${item.title}`}
                        title="Edit record"
                        onClick={() => setEditor({ record: item })}
                    >
                        <Pencil size={17} />
                    </button>
                )}

                {type === 'leads' && item.status === 'qualified' && (
                    <button
                        className="crm-icon-button"
                        title="Convert lead to customer"
                        aria-label={`Convert ${item.title}`}
                        onClick={() =>
                            setConfirmation({ action: 'convert', item })
                        }
                    >
                        <ArrowRight size={17} />
                    </button>
                )}

                {(type !== 'quotations' || item.status === 'draft') && (
                    <button
                        className="crm-icon-button crm-remove"
                        title="Remove preview record"
                        aria-label={`Remove ${item.title}`}
                        onClick={() =>
                            setConfirmation({ action: 'remove', item })
                        }
                    >
                        <Trash2 size={17} />
                    </button>
                )}
            </div>
        );
    }

    function confirmAction() {
        const { action, item } = confirmation;

        const error = action === 'convert'
            ? convertLead(item.id)
            : remove(type, item.id);

        setMessage(error || (
            action === 'convert'
                ? 'Lead converted to a customer in preview.'
                : 'Preview record removed.'
        ));

        setConfirmation(null);
    }

    if (!enabled) {
        return <p>Customer relations preview is unavailable.</p>;
    }

    return (
        <div className="crm-workspace">
            <section className="crm-hero">
                <div>
                    <span className="crm-eyebrow">
                        ECCOMIIMOS customer relations
                    </span>
                    <h1>{config.title}</h1>
                    <p>{config.description}</p>

                    <button
                        className="crm-hero-button"
                        onClick={() => setEditor({ record: null })}
                    >
                        <Plus size={18} />
                        Add {config.singular.toLowerCase()}
                    </button>
                </div>

                <div className="crm-hero-art" aria-hidden="true">
                    <Icon size={112} strokeWidth={0.7} />
                </div>
            </section>

            <div className="crm-preview-notice">
                Development preview. All records are illustrative.
                No messages, appointments or quotations are transmitted.
            </div>

            <div className="crm-stat-grid">
                {stats.map(([label, value], index) => (
                    <article key={label}>
                        <div className="crm-stat-icon">
                            {index === 0 ? <Icon size={21} /> :
                                index === 1 ? <CalendarDays size={21} /> :
                                    index === 2 ? <UserRound size={21} /> :
                                        <ClipboardList size={21} />}
                        </div>
                        <span>{label}</span>
                        <strong>{value}</strong>
                    </article>
                ))}
            </div>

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
                <div className="crm-panel-heading">
                    <div>
                        <h2>{config.title} directory</h2>
                        <p>Manage and review your preview records.</p>
                    </div>

                    <div className="crm-view-toggle">
                        <button
                            className="crm-icon-button"
                            aria-label="Table view"
                            aria-pressed={view === 'table'}
                            onClick={() => setView('table')}
                        >
                            <List size={18} />
                        </button>
                        <button
                            className="crm-icon-button"
                            aria-label="Card view"
                            aria-pressed={view === 'grid'}
                            onClick={() => setView('grid')}
                        >
                            <LayoutGrid size={18} />
                        </button>
                    </div>
                </div>

                <div className="crm-toolbar">
                    <label className="crm-search">
                        <Search size={18} />
                        <input
                            aria-label="Search records"
                            placeholder={`Search ${config.title.toLowerCase()}...`}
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
                        {config.statuses.map(value => (
                            <option key={value} value={value}>
                                {value.replaceAll('-', ' ')}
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
                        <Icon size={44} strokeWidth={1.3} />
                        <h3>No matching records</h3>
                        <p>Adjust your filters or create a preview record.</p>
                    </div>
                ) : view === 'table' ? (
                    <div className="crm-table-wrap">
                        <table className="crm-table">
                            <thead>
                                <tr>
                                    <th>Name / reference</th>
                                    <th>Customer / contact</th>
                                    <th>
                                        {type === 'quotations' ? 'Total' :
                                            type === 'appointments' ? 'Schedule' :
                                                type === 'enquiries' ? 'Priority' :
                                                    type === 'leads' ? 'Interest' : 'Location'}
                                    </th>
                                    <th>Status</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>

                            <tbody>
                                {visible.map(item => (
                                    <tr key={item.id}>
                                        <td>
                                            <div className="crm-record-name">
                                                <span className="crm-avatar">
                                                    {item.title.slice(0, 2).toUpperCase()}
                                                </span>
                                                <div>
                                                    <strong>{item.title}</strong>
                                                    <small>
                                                        {item.reference || 'Preview record'}
                                                    </small>
                                                </div>
                                            </div>
                                        </td>
                                        <td>{secondary(item)}</td>
                                        <td>{additional(item)}</td>
                                        <td>
                                            <span className={`crm-status crm-status--${item.status}`}>
                                                {item.status.replaceAll('-', ' ')}
                                            </span>
                                        </td>
                                        <td>{actions(item)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <div className="crm-record-grid">
                        {visible.map(item => (
                            <article key={item.id}>
                                <div className="crm-record-card-header">
                                    <span className="crm-avatar">
                                        {item.title.slice(0, 2).toUpperCase()}
                                    </span>

                                    <span className={`crm-status crm-status--${item.status}`}>
                                        {item.status.replaceAll('-', ' ')}
                                    </span>
                                </div>

                                <h3>{item.title}</h3>
                                <p>{secondary(item)}</p>
                                <strong>{additional(item)}</strong>

                                <footer>{actions(item)}</footer>
                            </article>
                        ))}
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

                        <span>Page {currentPage} of {totalPages}</span>

                        <button
                            className="crm-icon-button"
                            disabled={currentPage >= totalPages}
                            aria-label="Next page"
                            onClick={() => setPage(currentPage + 1)}
                        >
                            <ChevronRight size={18} />
                        </button>
                    </div>
                </footer>
            </section>

            {editor && (
                <CrmDialog onClose={() => setEditor(null)}>
                    <CrmRecordForm
                        type={type}
                        record={editor.record}
                        onClose={() => setEditor(null)}
                    />
                </CrmDialog>
            )}

            {details && (
                <CrmDialog onClose={() => setDetails(null)}>
                    <CrmRecordDetails
                        type={type}
                        record={details}
                        onClose={() => setDetails(null)}
                        onEdit={() => {
                            setEditor({ record: details });
                            setDetails(null);
                        }}
                    />
                </CrmDialog>
            )}

            {confirmation && (
                <CrmDialog onClose={() => setConfirmation(null)}>
                    <div className="crm-details">
                        <h2>
                            {confirmation.action === 'convert'
                                ? 'Convert lead to customer?'
                                : 'Remove preview record?'}
                        </h2>

                        <p>{confirmation.item.title}</p>
                        <p className="crm-muted">
                            This action affects temporary preview records only.
                        </p>

                        <div className="crm-confirm-actions">
                            <button
                                className="crm-secondary"
                                onClick={() => setConfirmation(null)}
                            >
                                Cancel
                            </button>
                            <button
                                className={confirmation.action === 'remove'
                                    ? 'crm-danger'
                                    : 'crm-primary'}
                                onClick={confirmAction}
                            >
                                Confirm
                            </button>
                        </div>
                    </div>
                </CrmDialog>
            )}
        </div>
    );
}