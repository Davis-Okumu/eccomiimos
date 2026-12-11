import { useEffect, useRef, useState } from 'react';

import {
    Newspaper,
    Tags,
    PanelsTopLeft,
    LayoutTemplate,
    MessageSquare,
    CircleHelp,
    Plus,
    Search,
    Eye,
    Pencil,
    Trash2,
    ChevronLeft,
    ChevronRight,
    LayoutGrid,
    List,
    FileText,
    CheckCircle2,
    Archive,
    Image,
    X,
} from 'lucide-react';

import { useContentPreview } from '../../hooks/useContentPreview.js';
import { usePropertyPreview } from '../../hooks/usePropertyPreview.js';

import { contentModules } from
    '../../features/content/content.constants.js';

import { contentDate } from
    '../../features/content/content.utils.js';

import { matchesSearch } from
    '../../utils/management.utils.js';

import ContentRecordForm from
    '../../components/forms/ContentRecordForm.jsx';

import ContentRecordDetails from
    '../../components/common/ContentRecordDetails.jsx';

import { contentMediaSource } from
    '../../components/forms/ContentMediaSelector.jsx';

import './ContentManagementPage.css';

const icons = {
    articles: Newspaper,
    categories: Tags,
    pages: PanelsTopLeft,
    homepage: LayoutTemplate,
    testimonials: MessageSquare,
    faqs: CircleHelp,
};

const PAGE_SIZE = 9;

function ContentDialog({ children, onClose }) {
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
            className="content-dialog"
            onCancel={event => {
                event.preventDefault();
                onClose();
            }}
        >
            {children}
        </dialog>
    );
}

export default function ContentManagementPage({ type }) {
    const content = useContentPreview();
    const { media } = usePropertyPreview();

    const config = contentModules[type];
    const Icon = icons[type];

    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('');
    const [view, setView] = useState('grid');
    const [page, setPage] = useState(1);

    const [editor, setEditor] = useState(null);
    const [details, setDetails] = useState(null);
    const [removal, setRemoval] = useState(null);
    const [message, setMessage] = useState('');

    const records = content.records[type];

    const published = records.filter(item =>
        ['published', 'active'].includes(item.status),
    ).length;

    const drafts = records.filter(item =>
        ['draft', 'pending'].includes(item.status),
    ).length;

    const archived = records.filter(item =>
        ['archived', 'inactive', 'rejected'].includes(item.status),
    ).length;

    const filtered = records
        .filter(item =>
            (!status || item.status === status) &&
            matchesSearch(search, [
                item.title,
                item.slug,
                item.author,
                item.category,
                item.excerpt,
                item.body,
                item.status,
            ]),
        )
        .sort((a, b) =>
            Number(a.sortOrder || 0) -
            Number(b.sortOrder || 0),
        );

    const pages = Math.max(
        1,
        Math.ceil(filtered.length / PAGE_SIZE),
    );

    const currentPage = Math.min(page, pages);

    const visible = filtered.slice(
        (currentPage - 1) * PAGE_SIZE,
        currentPage * PAGE_SIZE,
    );

    function imageSource(item) {
        return contentMediaSource(
            media.find(entry => entry.id === item.mediaId),
        );
    }

    function subtitle(item) {
        if (type === 'articles') {
            return content.records.categories.find(
                category => category.id === item.categoryId,
            )?.title || 'Uncategorized';
        }

        return (
            item.sectionType ||
            item.category ||
            item.slug ||
            item.role ||
            config.singular
        );
    }

    function actions(item) {
        return (
            <div className="content-actions">
                <button
                    className="content-icon-button"
                    title="View content"
                    aria-label={`View ${item.title}`}
                    onClick={() => setDetails(item)}
                >
                    <Eye size={17} />
                </button>

                <button
                    className="content-icon-button"
                    title="Edit content"
                    aria-label={`Edit ${item.title}`}
                    onClick={() => setEditor({ record: item })}
                >
                    <Pencil size={17} />
                </button>

                {item.status !== 'published' && (
                    <button
                        className="content-icon-button content-remove"
                        title="Remove content"
                        aria-label={`Remove ${item.title}`}
                        onClick={() => setRemoval(item)}
                    >
                        <Trash2 size={17} />
                    </button>
                )}
            </div>
        );
    }

    if (!content.enabled) {
        return <p>Content preview is unavailable.</p>;
    }

    return (
        <div className="content-workspace">
            <section className="content-hero">
                <div className="content-hero-copy">
                    <span className="content-eyebrow">
                        ECCOMIIMOS digital presence
                    </span>

                    <h1>{config.title}</h1>

                    <p>{config.description}</p>

                    <button
                        className="content-hero-button"
                        onClick={() => setEditor({ record: null })}
                    >
                        <Plus size={18} />
                        Create {config.singular.toLowerCase()}
                    </button>
                </div>

                <div className="content-hero-art" aria-hidden="true">
                    <Icon size={100} strokeWidth={0.8} />
                </div>
            </section>

            <div className="content-notice">
                Development preview. Changes are temporary and are not
                synchronized with the public website.
            </div>

            <section className="content-stats">
                {[
                    ['Total records', records.length, FileText],
                    ['Published / active', published, CheckCircle2],
                    ['Draft / pending', drafts, Pencil],
                    ['Archived / inactive', archived, Archive],
                ].map(([label, value, StatIcon]) => (
                    <article key={label}>
                        <div>
                            <span>{label}</span>
                            <StatIcon size={20} />
                        </div>

                        <strong>{value}</strong>
                        <small>Content register</small>
                    </article>
                ))}
            </section>

            {message && (
                <div className="content-message" role="status">
                    <span>{message}</span>

                    <button
                        className="content-icon-button"
                        aria-label="Dismiss message"
                        onClick={() => setMessage('')}
                    >
                        <X size={16} />
                    </button>
                </div>
            )}

            <section className="content-panel">
                <header className="content-panel-header">
                    <div>
                        <h2>Content register</h2>
                        <p>Manage content, visibility and publication readiness.</p>
                    </div>

                    <span>{records.length} records</span>
                </header>

                <div className="content-toolbar">
                    <label className="content-search">
                        <Search size={18} />

                        <input
                            aria-label="Search content"
                            placeholder="Search content..."
                            value={search}
                            onChange={event => {
                                setSearch(event.target.value);
                                setPage(1);
                            }}
                        />
                    </label>

                    <select
                        aria-label="Filter publication status"
                        value={status}
                        onChange={event => {
                            setStatus(event.target.value);
                            setPage(1);
                        }}
                    >
                        <option value="">All statuses</option>

                        {config.statuses.map(option => (
                            <option key={option} value={option}>
                                {option}
                            </option>
                        ))}
                    </select>

                    <button
                        className="content-secondary"
                        onClick={() => {
                            setSearch('');
                            setStatus('');
                            setPage(1);
                        }}
                    >
                        Clear filters
                    </button>

                    <div className="content-view-switch">
                        <button
                            className={view === 'grid' ? 'active' : ''}
                            aria-label="Grid view"
                            aria-pressed={view === 'grid'}
                            onClick={() => setView('grid')}
                        >
                            <LayoutGrid size={18} />
                        </button>

                        <button
                            className={view === 'list' ? 'active' : ''}
                            aria-label="List view"
                            aria-pressed={view === 'list'}
                            onClick={() => setView('list')}
                        >
                            <List size={19} />
                        </button>
                    </div>
                </div>

                {!visible.length ? (
                    <div className="content-empty">
                        <Icon size={48} strokeWidth={1.2} />
                        <h3>No matching content</h3>
                        <p>Create a new record or adjust your filters.</p>
                    </div>
                ) : view === 'grid' ? (
                    <div className="content-card-grid">
                        {visible.map(item => (
                            <article
                                key={item.id}
                                className="content-record-card"
                            >
                                <div className="content-card-image">
                                    {imageSource(item) ? (
                                        <img
                                            src={imageSource(item)}
                                            alt=""
                                            loading="lazy"
                                        />
                                    ) : (
                                        <Icon size={46} strokeWidth={1} />
                                    )}

                                    <span className={`content-status status-${item.status}`}>
                                        {item.status}
                                    </span>
                                </div>

                                <div className="content-card-body">
                                    <small>{subtitle(item)}</small>
                                    <h3>{item.title}</h3>

                                    <p>
                                        {item.excerpt ||
                                            item.body ||
                                            item.description ||
                                            'No description provided.'}
                                    </p>

                                    <footer>
                                        <span>
                                            {contentDate(
                                                item.updatedAt ||
                                                item.publishedAt,
                                            )}
                                        </span>

                                        {actions(item)}
                                    </footer>
                                </div>
                            </article>
                        ))}
                    </div>
                ) : (
                    <div className="content-table-wrap">
                        <table className="content-table">
                            <thead>
                                <tr>
                                    <th>Content</th>
                                    <th>Category / type</th>
                                    <th>Status</th>
                                    <th>Last publication</th>
                                    <th>Actions</th>
                                </tr>
                            </thead>

                            <tbody>
                                {visible.map(item => (
                                    <tr key={item.id}>
                                        <td>
                                            <div className="content-table-name">
                                                <span>
                                                    {imageSource(item) ? (
                                                        <img
                                                            src={imageSource(item)}
                                                            alt=""
                                                        />
                                                    ) : (
                                                        <Image size={20} />
                                                    )}
                                                </span>

                                                <strong>{item.title}</strong>
                                            </div>
                                        </td>

                                        <td>{subtitle(item)}</td>

                                        <td>
                                            <span className={`content-status status-${item.status}`}>
                                                {item.status}
                                            </span>
                                        </td>

                                        <td>
                                            {contentDate(item.publishedAt)}
                                        </td>

                                        <td>{actions(item)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                <footer className="content-pagination">
                    <span>{filtered.length} matching records</span>

                    <div>
                        <button
                            className="content-icon-button"
                            aria-label="Previous page"
                            disabled={currentPage <= 1}
                            onClick={() => setPage(currentPage - 1)}
                        >
                            <ChevronLeft size={18} />
                        </button>

                        <span>Page {currentPage} of {pages}</span>

                        <button
                            className="content-icon-button"
                            aria-label="Next page"
                            disabled={currentPage >= pages}
                            onClick={() => setPage(currentPage + 1)}
                        >
                            <ChevronRight size={18} />
                        </button>
                    </div>
                </footer>
            </section>

            {editor && (
                <ContentDialog onClose={() => setEditor(null)}>
                    <ContentRecordForm
                        type={type}
                        record={editor.record}
                        onClose={() => setEditor(null)}
                    />
                </ContentDialog>
            )}

            {details && (
                <ContentDialog onClose={() => setDetails(null)}>
                    <ContentRecordDetails
                        type={type}
                        record={details}
                        onClose={() => setDetails(null)}
                        onEdit={() => {
                            setEditor({ record: details });
                            setDetails(null);
                        }}
                    />
                </ContentDialog>
            )}

            {removal && (
                <ContentDialog onClose={() => setRemoval(null)}>
                    <div className="content-details">
                        <h2>Remove content?</h2>
                        <p>{removal.title}</p>

                        <div className="content-notice">
                            Only the temporary preview record will be removed.
                        </div>

                        <div className="content-editor-footer">
                            <button
                                className="content-secondary"
                                onClick={() => setRemoval(null)}
                            >
                                Cancel
                            </button>

                            <button
                                className="content-danger"
                                onClick={() => {
                                    const error = content.remove(
                                        type,
                                        removal.id,
                                    );

                                    setMessage(
                                        error || 'Preview content removed.',
                                    );

                                    setRemoval(null);
                                }}
                            >
                                Remove record
                            </button>
                        </div>
                    </div>
                </ContentDialog>
            )}
        </div>
    );
}