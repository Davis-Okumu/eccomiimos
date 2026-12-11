import { useMemo, useState } from 'react';

import {
    FileText,
    Download,
    LockKeyhole,
    Search,
    FolderOpen,
    ShieldCheck,
    Eye,
} from 'lucide-react';

import AccountSection from
    '../../../components/account/AccountSection.jsx';

import {
    usePageTitle,
} from '../../../hooks/usePageTitle.js';

import {
    DOCUMENT_TYPES,
} from '../../../features/documents/document-api.contract.js';

import './DocumentWorkspacePage.css';

const EXAMPLES = Object.freeze([
    {
        id: 'example-1',
        title: 'Sample property reservation agreement',
        type: 'agreement',
        version: 1,
        description:
            'Illustration of a reservation agreement supplied by ECCOMIIMOS.',
    },
    {
        id: 'example-2',
        title: 'Sample construction quotation',
        type: 'quotation',
        version: 2,
        description:
            'Illustration of a quotation and its associated scope of work.',
    },
    {
        id: 'example-3',
        title: 'Sample project progress report',
        type: 'project_document',
        version: 1,
        description:
            'Illustration of a construction progress report.',
    },
]);

export default function DocumentWorkspacePage() {
    usePageTitle('My documents');

    const [search, setSearch] = useState('');
    const [type, setType] = useState('');
    const [selected, setSelected] = useState(null);

    const filtered = useMemo(() => {
        const query = search.trim().toLowerCase();

        return EXAMPLES.filter(item =>
            (!type || type === item.type) &&
            (
                !query ||
                `${item.title} ${item.description}`
                    .toLowerCase()
                    .includes(query)
            ),
        );
    }, [search, type]);

    return (
        <AccountSection
            title="My documents"
            description="Find agreements, quotations, project documents and financial records shared with your account."
        >
            <div className="cdw-workspace">

                <section className="cdw-security">
                    <ShieldCheck size={28} />

                    <div>
                        <h3>A secure place for your documents</h3>

                        <p>
                            Private files require an authenticated
                            account and an explicit access grant.
                            Your documents are not publicly accessible.
                        </p>
                    </div>
                </section>

                <div className="cdw-notice" role="status">
                    <LockKeyhole size={18} />

                    <span>
                        Development preview. The examples below
                        are fictional. No private documents have
                        been requested or downloaded.
                    </span>
                </div>

                <div className="cdw-metrics">
                    <div>
                        <span>Real documents loaded</span>
                        <strong>0</strong>
                    </div>

                    <div>
                        <span>Illustrative documents</span>
                        <strong>{EXAMPLES.length}</strong>
                    </div>

                    <div>
                        <span>Account access</span>
                        <strong className="cdw-small-value">
                            Not connected
                        </strong>
                    </div>
                </div>

                <div className="cdw-toolbar">
                    <label className="cdw-search">
                        <Search size={18} />

                        <input
                            type="search"
                            aria-label="Search documents"
                            placeholder="Search sample documents"
                            value={search}
                            onChange={event =>
                                setSearch(event.target.value)
                            }
                        />
                    </label>

                    <select
                        aria-label="Document category"
                        value={type}
                        onChange={event =>
                            setType(event.target.value)
                        }
                    >
                        <option value="">All document types</option>

                        {Object.entries(DOCUMENT_TYPES).map(
                            ([value, label]) => (
                                <option key={value} value={value}>
                                    {label}
                                </option>
                            ),
                        )}
                    </select>
                </div>

                <div className="cdw-results">
                    <h3>Illustrative document library</h3>

                    <span>
                        {filtered.length} examples
                    </span>
                </div>

                <div className="cdw-list">

                    {filtered.map(item => (
                        <article
                            className="cdw-document"
                            key={item.id}
                        >
                            <div className="cdw-file-icon">
                                <FileText size={25} />
                            </div>

                            <div className="cdw-document-body">
                                <span className="cdw-category">
                                    {DOCUMENT_TYPES[item.type]}
                                </span>

                                <h4>{item.title}</h4>

                                <p>{item.description}</p>

                                <div className="cdw-tags">
                                    <span>PDF example</span>
                                    <span>
                                        Version {item.version}
                                    </span>
                                    <span>Preview only</span>
                                </div>
                            </div>

                            <div className="cdw-actions">
                                <button
                                    type="button"
                                    onClick={() =>
                                        setSelected(item)
                                    }
                                >
                                    <Eye size={16} />
                                    Details
                                </button>

                                <button
                                    disabled
                                    type="button"
                                    title="Genuine account access required"
                                >
                                    <Download size={16} />
                                    Download
                                </button>
                            </div>
                        </article>
                    ))}

                    {!filtered.length && (
                        <div className="cdw-empty">
                            <FolderOpen size={36} />
                            <h3>No matching examples</h3>
                            <p>Try another search or category.</p>

                            <button
                                type="button"
                                onClick={() => {
                                    setSearch('');
                                    setType('');
                                }}
                            >
                                Clear filters
                            </button>
                        </div>
                    )}
                </div>

                {selected && (
                    <section
                        className="cdw-detail"
                        aria-label="Selected document details"
                    >
                        <div className="cdw-detail-heading">
                            <h3>Document details</h3>

                            <button
                                type="button"
                                onClick={() => setSelected(null)}
                            >
                                Close
                            </button>
                        </div>

                        <dl>
                            <dt>Document</dt>
                            <dd>{selected.title}</dd>

                            <dt>Category</dt>
                            <dd>
                                {DOCUMENT_TYPES[selected.type]}
                            </dd>

                            <dt>Version</dt>
                            <dd>{selected.version}</dd>

                            <dt>Description</dt>
                            <dd>{selected.description}</dd>

                            <dt>Access</dt>
                            <dd>Illustrative only</dd>
                        </dl>

                        <p>
                            No actual file is attached to this
                            example.
                        </p>
                    </section>
                )}
            </div>
        </AccountSection>
    );
}
