import DocumentRelationshipsPanel from
    './DocumentRelationshipsPanel.jsx';

import {
    useContext,
    useMemo,
    useState,
} from 'react';

import {
    FileText,
    FolderOpen,
    Search,
    Plus,
    Download,
    Archive,
    History,
    ShieldCheck,
    Users,
    Upload,
    Pencil,
    X,
} from 'lucide-react';

import {
    AuthContext,
} from '../../context/AuthContext.js';

import {
    DOCUMENT_TYPES,
} from '../../features/documents/document-api.contract.js';

import {
    createDocumentPreview,
    mutateDocumentPreview,
} from '../../features/documents/document-preview.js';

import './DocumentManagementPage.css';

const INITIAL_FORM = {
    title: '',
    documentType: 'agreement',
    description: '',
};

function dateLabel(value) {
    const date = new Date(value);

    return Number.isNaN(date.getTime())
        ? 'Unavailable'
        : date.toLocaleDateString('en-KE', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
        });
}

export default function DocumentManagementPage() {
    const auth = useContext(AuthContext);

    const [records, setRecords] = useState(
        createDocumentPreview,
    );

    const [search, setSearch] = useState('');
    const [category, setCategory] = useState('');
    const [tab, setTab] = useState('active');

    const [selectedId, setSelectedId] = useState(null);
    const [detailTab, setDetailTab] = useState('details');

    const [form, setForm] = useState(null);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');

    const [customer, setCustomer] = useState(
        'Example customer A',
    );

    const [canDownload, setCanDownload] = useState(true);
    const [notes, setNotes] = useState('');
    const [confirmation, setConfirmation] = useState(null);

    const selected = records.find(
        record => record.id === selectedId,
    );

    const filtered = useMemo(() => {
        const query = search.trim().toLowerCase();

        return records.filter(record =>
            record.status === tab &&
            (!category ||
                record.documentType === category) &&
            (
                !query ||
                `${record.title} ${record.description}`
                    .toLowerCase()
                    .includes(query)
            ),
        );
    }, [records, tab, category, search]);

    const activeCount = records.filter(
        record => record.status === 'active',
    ).length;

    const archivedCount = records.filter(
        record => record.status === 'archived',
    ).length;

    const grantCount = records.reduce(
        (total, record) =>
            total +
            record.grants.filter(
                grant => !grant.revoked,
            ).length,
        0,
    );

    function openDocument(record) {
        setSelectedId(record.id);
        setDetailTab('details');
        setConfirmation(null);
        setForm(null);
        setError('');
        setNotes('');
        setCustomer('Example customer A');
        setCanDownload(true);
    }

    function runOperation(operation, input = {}) {
        if (!selected) return false;

        try {
            const updated = mutateDocumentPreview(
                selected,
                operation,
                input,
            );

            setRecords(current =>
                current.map(record =>
                    record.id === updated.id
                        ? updated
                        : record,
                ),
            );

            setError('');
            setMessage(
                `Sample document ${operation} completed. No backend request was made.`,
            );

            setConfirmation(null);

            return true;
        } catch (operationError) {
            setError(operationError.message);
            return false;
        }
    }

    function submitForm(event) {
        event.preventDefault();

        const title = form.title.trim();
        const description = form.description.trim();

        if (
            !title ||
            title.length > 255 ||
            description.length > 5000
        ) {
            setError('Review the document information.');
            return;
        }

        if (form.mode === 'edit') {
            if (
                runOperation('edit', {
                    title,
                    description,
                })
            ) {
                setForm(null);
            }

            return;
        }

        const createdAt = new Date().toISOString();

        const record = {
            id: `sample-${crypto.randomUUID()}`,
            title,
            description,
            documentType: form.documentType,
            status: 'active',
            createdAt,
            versionNumber: 1,
            evidenceProtected: false,

            versions: [{
                number: 1,
                createdAt,
                notes: 'Initial simulated PDF upload',
            }],

            grants: [],
        };

        setRecords(current => [
            record,
            ...current,
        ]);

        setForm(null);
        setError('');
        setTab('active');
        setSearch('');
        setCategory('');
        openDocument(record);

        setMessage(
            'Sample document created. No file was uploaded.',
        );
    }

    if (auth?.previewActive !== true) {
        return (
            <section className="adm-docs">
                <h1>Document management</h1>

                <p>
                    The document workspace requires a verified
                    administrator session. Live integration
                    is not connected.
                </p>
            </section>
        );
    }

    return (
        <div className="adm-docs">

            <header className="adm-docs-hero">
                <div>
                    <span className="adm-docs-eyebrow">
                        Business operations
                    </span>

                    <h1>Document management</h1>

                    <p>
                        Manage property, construction and
                        financial document records, versions
                        and customer access.
                    </p>
                </div>

                <button
                    className="adm-docs-primary"
                    type="button"
                    onClick={() => {
                        setForm({
                            ...INITIAL_FORM,
                            mode: 'create',
                        });

                        setSelectedId(null);
                        setError('');
                        setConfirmation(null);
                    }}
                >
                    <Plus size={18} />
                    Simulate PDF upload
                </button>
            </header>

            <div className="adm-docs-notice">
                <ShieldCheck size={21} />

                <div>
                    <strong>Isolated development preview</strong>

                    <p>
                        All records are fictional. Changes are
                        temporary and reset when the page is
                        reopened. No files, customer records or
                        financial evidence are accessed.
                    </p>
                </div>
            </div>

            {message && (
                <div className="adm-docs-message" role="status">
                    {message}

                    <button
                        aria-label="Dismiss message"
                        type="button"
                        onClick={() => setMessage('')}
                    >
                        <X size={16} />
                    </button>
                </div>
            )}

            {error && (
                <p
                    className="adm-docs-error"
                    role="alert"
                >
                    {error}
                </p>
            )}

            <div className="adm-docs-metrics">
                {[
                    ['Sample documents', records.length],
                    ['Active', activeCount],
                    ['Archived', archivedCount],
                    ['Sample access grants', grantCount],
                ].map(([label, value]) => (
                    <article key={label}>
                        <span>{label}</span>
                        <strong>{value}</strong>
                    </article>
                ))}
            </div>

            <div
                className="adm-docs-tabs"
                aria-label="Document status"
            >
                {[
                    ['active', 'Active documents'],
                    ['archived', 'Archived documents'],
                ].map(([value, label]) => (
                    <button
                        type="button"
                        key={value}
                        aria-pressed={tab === value}
                        onClick={() => {
                            setTab(value);
                            setSelectedId(null);
                            setForm(null);
                            setConfirmation(null);
                        }}
                    >
                        {label}
                    </button>
                ))}
            </div>

            <section className="adm-docs-panel">
                <div className="adm-docs-toolbar">
                    <label className="adm-docs-search">
                        <Search size={18} />

                        <input
                            type="search"
                            aria-label="Search documents"
                            placeholder="Search documents"
                            value={search}
                            onChange={event =>
                                setSearch(event.target.value)
                            }
                        />
                    </label>

                    <select
                        aria-label="Document category"
                        value={category}
                        onChange={event =>
                            setCategory(event.target.value)
                        }
                    >
                        <option value="">All categories</option>

                        {Object.entries(DOCUMENT_TYPES).map(
                            ([value, label]) => (
                                <option key={value} value={value}>
                                    {label}
                                </option>
                            ),
                        )}
                    </select>

                    <span className="adm-docs-count">
                        {filtered.length} records
                    </span>
                </div>

                <div className="adm-docs-table-wrap">
                    <table>
                        <thead>
                            <tr>
                                <th>Document</th>
                                <th>Category</th>
                                <th>Version</th>
                                <th>Access grants</th>
                                <th>Created</th>
                                <th>Actions</th>
                            </tr>
                        </thead>

                        <tbody>
                            {filtered.map(record => (
                                <tr key={record.id}>
                                    <td>
                                        <div className="adm-docs-file">
                                            <FileText size={22} />

                                            <div>
                                                <strong>
                                                    {record.title}
                                                </strong>

                                                <small>
                                                    {record.evidenceProtected
                                                        ? 'Protected evidence example'
                                                        : 'Private PDF example'}
                                                </small>
                                            </div>
                                        </div>
                                    </td>

                                    <td>
                                        {DOCUMENT_TYPES[
                                            record.documentType
                                        ]}
                                    </td>

                                    <td>
                                        v{record.versionNumber}
                                    </td>

                                    <td>
                                        {record.grants.filter(
                                            grant => !grant.revoked,
                                        ).length}
                                    </td>

                                    <td>
                                        {dateLabel(record.createdAt)}
                                    </td>

                                    <td>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                openDocument(record)
                                            }
                                        >
                                            Manage
                                        </button>
                                    </td>
                                </tr>
                            ))}

                            {!filtered.length && (
                                <tr>
                                    <td colSpan={6}>
                                        <div className="adm-docs-empty">
                                            <FolderOpen size={34} />
                                            <h3>No matching documents</h3>
                                            <p>
                                                Change the selected
                                                filters.
                                            </p>
                                        </div>
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </section>

            {form && (
                <section className="adm-docs-panel adm-docs-editor">

                    <div className="adm-docs-heading">
                        <h2>
                            {form.mode === 'edit'
                                ? 'Edit sample metadata'
                                : 'Simulate a PDF upload'}
                        </h2>

                        <button
                            type="button"
                            onClick={() => setForm(null)}
                        >
                            Cancel
                        </button>
                    </div>

                    <form onSubmit={submitForm}>
                        <label>
                            Document title

                            <input
                                required
                                maxLength={255}
                                value={form.title}
                                onChange={event =>
                                    setForm(current => ({
                                        ...current,
                                        title: event.target.value,
                                    }))
                                }
                            />
                        </label>

                        <label>
                            Document category

                            <select
                                disabled={form.mode === 'edit'}
                                value={form.documentType}
                                onChange={event =>
                                    setForm(current => ({
                                        ...current,
                                        documentType:
                                            event.target.value,
                                    }))
                                }
                            >
                                {Object.entries(DOCUMENT_TYPES).map(
                                    ([value, label]) => (
                                        <option
                                            key={value}
                                            value={value}
                                        >
                                            {label}
                                        </option>
                                    ),
                                )}
                            </select>
                        </label>

                        <label>
                            Description

                            <textarea
                                rows={4}
                                maxLength={5000}
                                value={form.description}
                                onChange={event =>
                                    setForm(current => ({
                                        ...current,
                                        description:
                                            event.target.value,
                                    }))
                                }
                            />
                        </label>

                        {form.mode === 'create' && (
                            <div className="adm-docs-upload">
                                <Upload size={29} />

                                <strong>Simulated PDF attachment</strong>

                                <p>
                                    No real file selection or
                                    upload is required in preview.
                                </p>
                            </div>
                        )}

                        <button
                            className="adm-docs-primary"
                            type="submit"
                        >
                            {form.mode === 'edit'
                                ? 'Save sample changes'
                                : 'Create sample document'}
                        </button>
                    </form>
                </section>
            )}

            {selected && !form && (
                <section className="adm-docs-panel adm-docs-details">
                    <div className="adm-docs-heading">
                        <div>
                            <span className="adm-docs-eyebrow">
                                Selected sample document
                            </span>

                            <h2>{selected.title}</h2>
                        </div>

                        <button
                            type="button"
                            onClick={() => {
                                setSelectedId(null);
                                setConfirmation(null);
                            }}
                        >
                            <X size={17} />
                            Close
                        </button>
                    </div>

                    <div className="adm-docs-tabs">
                        {[
                            ['details', 'Details'],
                            ['versions', 'Version history'],
                            ['access', 'Customer access'],
                            ['relationships', 'Related records'],
                        ].map(([value, label]) => (
                            <button
                                key={value}
                                type="button"
                                aria-pressed={detailTab === value}
                                onClick={() => {
                                    setDetailTab(value);
                                    setConfirmation(null);
                                }}
                            >
                                {label}
                            </button>
                        ))}
                    </div>

                    {detailTab === 'details' && (
                        <>
                            <dl className="adm-docs-definition">
                                <dt>Category</dt>
                                <dd>
                                    {DOCUMENT_TYPES[
                                        selected.documentType
                                    ]}
                                </dd>

                                <dt>Description</dt>
                                <dd>
                                    {selected.description ||
                                        'No description'}
                                </dd>

                                <dt>Status</dt>
                                <dd>{selected.status}</dd>

                                <dt>Current version</dt>
                                <dd>{selected.versionNumber}</dd>

                                <dt>Evidence protection</dt>
                                <dd>
                                    {selected.evidenceProtected
                                        ? 'Protected example'
                                        : 'Not registered as evidence'}
                                </dd>
                            </dl>

                            <div className="adm-docs-actions">
                                <button
                                    disabled
                                    type="button"
                                >
                                    <Download size={16} />
                                    Download unavailable
                                </button>

                                <button
                                    type="button"
                                    disabled={
                                        selected.status !== 'active' ||
                                        selected.evidenceProtected
                                    }
                                    onClick={() => setForm({
                                        mode: 'edit',
                                        title: selected.title,
                                        documentType:
                                            selected.documentType,
                                        description:
                                            selected.description,
                                    })}
                                >
                                    <Pencil size={16} />
                                    Edit metadata
                                </button>

                                <button
                                    className="adm-docs-danger"
                                    type="button"
                                    disabled={
                                        selected.status !== 'active' ||
                                        selected.evidenceProtected
                                    }
                                    onClick={() =>
                                        setConfirmation('archive')
                                    }
                                >
                                    <Archive size={16} />
                                    Archive
                                </button>
                            </div>
                        </>
                    )}

                    {detailTab === 'versions' && (
                        <>
                            <div className="adm-docs-subheading">
                                <History size={20} />

                                <h3>Document version history</h3>
                            </div>

                            {selected.versions.map(version => (
                                <article
                                    className="adm-docs-version"
                                    key={version.number}
                                >
                                    <FileText size={21} />

                                    <div>
                                        <strong>
                                            Version {version.number}
                                        </strong>

                                        <p>{version.notes}</p>

                                        <small>
                                            {dateLabel(version.createdAt)}
                                        </small>
                                    </div>

                                    {selected.versionNumber ===
                                        version.number && (
                                        <span className="adm-docs-badge">
                                            Current
                                        </span>
                                    )}
                                </article>
                            ))}

                            <label className="adm-docs-field">
                                Replacement notes

                                <textarea
                                    maxLength={5000}
                                    rows={3}
                                    value={notes}
                                    onChange={event =>
                                        setNotes(event.target.value)
                                    }
                                />
                            </label>

                            <button
                                type="button"
                                disabled={
                                    selected.status !== 'active' ||
                                    selected.evidenceProtected
                                }
                                onClick={() =>
                                    setConfirmation('replace')
                                }
                            >
                                <Upload size={17} />
                                Simulate new PDF version
                            </button>

                            <p className="adm-docs-muted">
                                Replacing a file preserves its previous
                                versions and revokes existing access
                                grants.
                            </p>
                        </>
                    )}

                    {detailTab === 'relationships' && (
                        <DocumentRelationshipsPanel
                            key={selected.id}
                            document={selected}
                            onOperation={runOperation}
                        />
                    )}

                    {detailTab === 'access' && (
                        <>
                            <div className="adm-docs-subheading">
                                <Users size={20} />
                                <h3>Customer access grants</h3>
                            </div>

                            {selected.grants.map(grant => (
                                <div
                                    className="adm-docs-grant"
                                    key={grant.client}
                                >
                                    <div>
                                        <strong>{grant.client}</strong>

                                        <small>
                                            {grant.revoked
                                                ? 'Revoked'
                                                : grant.canDownload
                                                    ? 'Download permitted'
                                                    : 'Metadata access only'}
                                        </small>
                                    </div>

                                    <button
                                        type="button"
                                        disabled={
                                            grant.revoked ||
                                            selected.status !== 'active'
                                        }
                                        onClick={() => runOperation(
                                            'revoke',
                                            { client: grant.client },
                                        )}
                                    >
                                        Revoke
                                    </button>
                                </div>
                            ))}

                            {!selected.grants.length && (
                                <p className="adm-docs-muted">
                                    No sample access grants.
                                </p>
                            )}

                            {selected.status === 'active' && (
                                <form
                                    className="adm-docs-grant-form"
                                    onSubmit={event => {
                                        event.preventDefault();

                                        runOperation('grant', {
                                            client: customer,
                                            canDownload,
                                        });
                                    }}
                                >
                                    <label>
                                        Sample customer

                                        <select
                                            value={customer}
                                            onChange={event =>
                                                setCustomer(
                                                    event.target.value,
                                                )
                                            }
                                        >
                                            <option>
                                                Example customer A
                                            </option>

                                            <option>
                                                Example customer B
                                            </option>
                                        </select>
                                    </label>

                                    <label className="adm-docs-checkbox">
                                        <input
                                            type="checkbox"
                                            checked={canDownload}
                                            onChange={event =>
                                                setCanDownload(
                                                    event.target.checked,
                                                )
                                            }
                                        />

                                        Allow PDF download
                                    </label>

                                    <button
                                        className="adm-docs-primary"
                                        type="submit"
                                    >
                                        Simulate access grant
                                    </button>
                                </form>
                            )}
                        </>
                    )}

                    {confirmation && (
                        <div
                            className="adm-docs-confirmation"
                            role="group"
                            aria-label="Confirm sample operation"
                        >
                            <h3>
                                {confirmation === 'archive'
                                    ? 'Archive sample document?'
                                    : 'Create sample replacement?'}
                            </h3>

                            <p>
                                Existing sample access grants
                                will be revoked. Previous
                                versions remain preserved.
                            </p>

                            <div className="adm-docs-actions">
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (
                                            runOperation(
                                                confirmation,
                                                { notes },
                                            )
                                        ) {
                                            setNotes('');
                                        }
                                    }}
                                >
                                    Confirm
                                </button>

                                <button
                                    type="button"
                                    onClick={() =>
                                        setConfirmation(null)
                                    }
                                >
                                    Cancel
                                </button>
                            </div>
                        </div>
                    )}
                </section>
            )}

        </div>
    );
}
