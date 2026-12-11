import { useEffect, useRef, useState } from 'react';
import {
    Plus, Search, Pencil, Trash2, Eye,
    HardHat, ChevronLeft, ChevronRight, X,
} from 'lucide-react';

import { useConstructionPreview } from '../../hooks/useConstructionPreview.js';
import { usePropertyPreview } from '../../hooks/usePropertyPreview.js';
import { constructionModules } from '../../features/construction/construction.constants.js';
import { matchesSearch, formatMoney } from '../../utils/management.utils.js';
import ConstructionRecordForm from '../../components/forms/ConstructionRecordForm.jsx';

import './ConstructionRecordsPage.css';

const PAGE_SIZE = 8;

function Dialog({ children, onClose }) {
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
            className="construction-dialog"
            onCancel={event => {
                event.preventDefault();
                onClose();
            }}
        >
            {children}
        </dialog>
    );
}

export default function ConstructionRecordsPage({ type }) {
    const { enabled, records, remove } = useConstructionPreview();
    const { media } = usePropertyPreview();
    const config = constructionModules[type];

    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('');
    const [page, setPage] = useState(1);
    const [editor, setEditor] = useState(null);
    const [details, setDetails] = useState(null);
    const [deletion, setDeletion] = useState(null);
    const [message, setMessage] = useState('');

    const items = records[type];

    const filtered = items.filter(item =>
        (!status || item.status === status) &&
        matchesSearch(search, [
            item.title,
            item.location,
            item.description,
            item.status,
        ]),
    );

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);

    const visible = filtered.slice(
        (currentPage - 1) * PAGE_SIZE,
        currentPage * PAGE_SIZE,
    );

    const completed = items.filter(item =>
        ['completed', 'published', 'active', 'closed'].includes(item.status),
    ).length;

    const active = items.filter(item =>
        ['ongoing', 'in-progress', 'reviewing', 'contacted'].includes(item.status),
    ).length;

    function relatedName(item) {
        if (type === 'milestones') {
            return records.projects.find(
                project => project.id === item.projectId,
            )?.title || 'Unassigned project';
        }

        return item.location ||
            records.categories.find(
                category => category.id === item.categoryId,
            )?.title || 'General';
    }

    function confirmRemoval() {
        const removed = remove(type, deletion.id);

        setMessage(removed
            ? 'Preview record removed.'
            : 'This record is linked to another record and cannot be removed.');

        setDeletion(null);
    }

    if (!enabled) {
        return <p>Construction preview is unavailable.</p>;
    }

    return (
        <div className="construction-workspace">
            <header className="construction-heading">
                <div>
                    <div className="construction-eyebrow">Construction management</div>
                    <h1>{config.title}</h1>
                    <p>{config.description}</p>
                </div>

                <button
                    className="construction-primary"
                    onClick={() => setEditor({ record: null })}
                >
                    <Plus size={18} /> Add {config.singular.toLowerCase()}
                </button>
            </header>

            <div className="construction-notice">
                Illustrative records only. Changes are temporary and are not sent to the server.
            </div>

            <div className="construction-stats">
                {[
                    ['Total records', items.length],
                    ['Completed / published', completed],
                    ['In progress', active],
                    ['Matching results', filtered.length],
                ].map(([label, value]) => (
                    <article key={label}>
                        <span>{label}</span>
                        <strong>{value}</strong>
                    </article>
                ))}
            </div>

            {message && (
                <div className="construction-notice" role="status">
                    {message}
                    <button onClick={() => setMessage('')} aria-label="Dismiss message">
                        <X size={16} />
                    </button>
                </div>
            )}

            <section className="construction-panel">
                <div className="construction-toolbar">
                    <label className="construction-search">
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
                        aria-label="Filter by status"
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

                    <button onClick={() => {
                        setSearch('');
                        setStatus('');
                        setPage(1);
                    }}>
                        Clear filters
                    </button>
                </div>

                {visible.length ? (
                    <div className="construction-table-wrap">
                        <table className="construction-table">
                            <thead>
                                <tr>
                                    <th>Name</th>
                                    <th>Category / location</th>
                                    <th>Status</th>
                                    {['projects', 'milestones'].includes(type) && <th>Progress</th>}
                                    {type === 'requests' && <th>Budget</th>}
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {visible.map(item => {
                                    const image = media.find(
                                        entry => entry.id === item.mediaIds?.[0],
                                    );

                                    return (
                                        <tr key={item.id}>
                                            <td>
                                                <div className="construction-record">
                                                    {image ? (
                                                        <img src={image.url} alt="" />
                                                    ) : (
                                                        <span className="construction-record__icon">
                                                            <HardHat size={21} />
                                                        </span>
                                                    )}
                                                    <div>
                                                        <strong>{item.title}</strong>
                                                        <small>Preview record</small>
                                                    </div>
                                                </div>
                                            </td>
                                            <td>{relatedName(item)}</td>
                                            <td>
                                                <span className={`construction-status status-${item.status}`}>
                                                    {item.status.replaceAll('-', ' ')}
                                                </span>
                                            </td>
                                            {['projects', 'milestones'].includes(type) && (
                                                <td>
                                                    <div className="construction-progress">
                                                        <progress max={100} value={item.progress || 0} />
                                                        <span>{item.progress || 0}%</span>
                                                    </div>
                                                </td>
                                            )}
                                            {type === 'requests' && <td>{formatMoney(item.budget)}</td>}
                                            <td>
                                                <div className="construction-actions">
                                                    <button title="View details" aria-label={`View ${item.title}`} onClick={() => setDetails(item)}>
                                                        <Eye size={17} />
                                                    </button>
                                                    <button title="Edit" aria-label={`Edit ${item.title}`} onClick={() => setEditor({ record: item })}>
                                                        <Pencil size={17} />
                                                    </button>
                                                    <button title="Remove" aria-label={`Remove ${item.title}`} onClick={() => setDeletion(item)}>
                                                        <Trash2 size={17} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <div className="construction-empty">
                        <HardHat size={38} />
                        <h3>No matching records</h3>
                        <p>Adjust your filters or create a preview record.</p>
                    </div>
                )}

                <footer className="construction-pagination">
                    <span>{filtered.length} records</span>
                    <div>
                        <button
                            disabled={currentPage <= 1}
                            onClick={() => setPage(currentPage - 1)}
                            aria-label="Previous page"
                        >
                            <ChevronLeft size={18} />
                        </button>
                        <span>Page {currentPage} of {totalPages}</span>
                        <button
                            disabled={currentPage >= totalPages}
                            onClick={() => setPage(currentPage + 1)}
                            aria-label="Next page"
                        >
                            <ChevronRight size={18} />
                        </button>
                    </div>
                </footer>
            </section>

            {editor && (
                <Dialog onClose={() => setEditor(null)}>
                    <ConstructionRecordForm
                        type={type}
                        record={editor.record}
                        onClose={() => setEditor(null)}
                    />
                </Dialog>
            )}

            {details && (
                <Dialog onClose={() => setDetails(null)}>
                    <div className="construction-detail">
                        <header>
                            <h2>{details.title}</h2>
                            <button onClick={() => setDetails(null)} aria-label="Close details">
                                <X size={20} />
                            </button>
                        </header>

                        <span className={`construction-status status-${details.status}`}>
                            {details.status}
                        </span>

                        <dl>
                            {config.fields.map(field => (
                                <div key={field.name}>
                                    <dt>{field.label}</dt>
                                    <dd>
                                        {field.type === 'category'
                                            ? records.categories.find(item => item.id === details[field.name])?.title || 'Not assigned'
                                            : field.type === 'project'
                                                ? records.projects.find(item => item.id === details[field.name])?.title || 'Not assigned'
                                                : String(details[field.name] ?? 'Not provided') || 'Not provided'}
                                    </dd>
                                </div>
                            ))}
                        </dl>

                        <button className="construction-primary" onClick={() => {
                            setEditor({ record: details });
                            setDetails(null);
                        }}>
                            <Pencil size={16} /> Edit record
                        </button>
                    </div>
                </Dialog>
            )}

            {deletion && (
                <Dialog onClose={() => setDeletion(null)}>
                    <div className="construction-detail">
                        <h2>Remove preview record?</h2>
                        <p>{deletion.title}</p>
                        <p>Linked records cannot be removed. No live business records will be affected.</p>
                        <div className="construction-confirm">
                            <button onClick={() => setDeletion(null)}>Cancel</button>
                            <button className="construction-danger" onClick={confirmRemoval}>Remove</button>
                        </div>
                    </div>
                </Dialog>
            )}
        </div>
    );
}