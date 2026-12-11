import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import {
    Megaphone,
    Users,
    Mail,
    MailCheck,
    Plus,
    Search,
    Copy,
    Pencil,
    Eye,
    CalendarClock,
    ShieldCheck,
    BarChart3,
    Bell,
    FileText,
    Check,
    X,
} from 'lucide-react';

import { useMarketingPreview } from '../../hooks/useMarketingPreview.js';
import {
    eligibleSubscribers,
    marketingDate,
    marketingId,
    percentage,
} from '../../features/marketing/marketing.utils.js';

import { audienceTypes } from '../../features/marketing/marketing.constants.js';
import MarketingCampaignEditor from '../../components/marketing/MarketingCampaignEditor.jsx';
import MarketingTemplateEditor from '../../components/marketing/MarketingTemplateEditor.jsx';
import MarketingEmailPreview from '../../components/marketing/MarketingEmailPreview.jsx';

import './MarketingManagementPage.css';

const titles = {
    overview: 'Marketing overview',
    campaigns: 'Campaigns',
    newsletters: 'Newsletters',
    subscribers: 'Newsletter subscribers',
    segments: 'Audience segments',
    templates: 'Email templates',
    notifications: 'Notifications',
    deliveries: 'Delivery monitoring',
    suppressions: 'Consent & suppressions',
    analytics: 'Campaign analytics',
};

function Status({ value }) {
    return <span className={`mk-status mk-status-${value}`}>{value}</span>;
}

function Stat({ label, value, icon: Icon, detail }) {
    return (
        <article className="mk-stat">
            <div className="mk-stat-top">
                <span>{label}</span>
                <div className="mk-stat-icon"><Icon size={20} /></div>
            </div>

            <strong>{value}</strong>
            <small>{detail || 'Illustrative preview data'}</small>
        </article>
    );
}

function DataTable({ columns, rows }) {
    return (
        <div className="mk-table-wrap">
            <table className="mk-table">
                <thead>
                    <tr>
                        {columns.map(column => <th key={column}>{column}</th>)}
                    </tr>
                </thead>

                <tbody>
                    {rows.map(row => (
                        <tr key={row.id}>
                            {row.cells.map((cell, index) => (
                                <td key={index}>{cell}</td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>

            {!rows.length && (
                <div className="mk-empty">
                    <Mail size={28} />
                    <strong>No matching records</strong>
                    <span>Try changing your search or filters.</span>
                </div>
            )}
        </div>
    );
}

export default function MarketingManagementPage({ module }) {
    const marketing = useMarketingPreview();
    const { enabled, data } = marketing;

    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState('all');
    const [searchParams, setSearchParams] = useSearchParams();

    const [editor, setEditor] = useState(() =>
        searchParams.get('create') === '1' &&
        ['campaigns', 'newsletters', 'templates'].includes(module)
            ? { initial: null }
            : null
    );

    function closeEditor() {
        setEditor(null);

        if (searchParams.has('create')) {
            const next = new URLSearchParams(searchParams);
            next.delete('create');
            setSearchParams(next, { replace: true });
        }
    }
    const [selected, setSelected] = useState(null);
    const [message, setMessage] = useState('');
    const [schedule, setSchedule] = useState('');
    const [scheduleId, setScheduleId] = useState(null);
    const [cancelId, setCancelId] = useState(null);
    const [deleteId, setDeleteId] = useState(null);

    const eligible = eligibleSubscribers(
        data.subscribers,
        data.suppressions,
        'confirmed_subscribers'
    );

    const delivered = data.deliveries.filter(item => item.status === 'delivered');
    const opened = delivered.filter(item => item.opened);
    const clicked = delivered.filter(item => item.clicked);

    const kind = module === 'newsletters' ? 'newsletter' : 'campaign';

    function openCreationStudio(initial = null) {
        setSelected(null);
        setScheduleId(null);
        setCancelId(null);
        setDeleteId(null);
        setEditor({ initial });

        requestAnimationFrame(() => {
            document
                .querySelector('.mk-creation-studio')
                ?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'start',
                });
        });
    }

    function matches(item) {
        return JSON.stringify(item)
            .toLowerCase()
            .includes(query.trim().toLowerCase());
    }

    function notify(error, success) {
        setMessage(error || success);
    }

    function scheduleSelected(event) {
        event.preventDefault();

        // Explicit EAT interpretation, independent of browser timezone.
        const value = schedule ? `${schedule}:00+03:00` : '';

        const error = marketing.scheduleCampaign(scheduleId, value);

        notify(error, 'Preview schedule saved. No email will be sent.');

        if (!error) {
            setScheduleId(null);
            setSchedule('');
        }
    }

    function toolbar(statuses = []) {
        return (
            <div className="mk-toolbar">
                <label className="mk-search">
                    <Search size={18} />
                    <input
                        aria-label="Search records"
                        placeholder="Search records..."
                        value={query}
                        onChange={event => setQuery(event.target.value)}
                    />
                </label>

                {statuses.length > 0 && (
                    <select
                        aria-label="Filter by status"
                        value={filter}
                        onChange={event => setFilter(event.target.value)}
                    >
                        <option value="all">All statuses</option>

                        {statuses.map(status => (
                            <option key={status} value={status}>{status}</option>
                        ))}
                    </select>
                )}
            </div>
        );
    }

    if (!enabled) {
        return (
            <section className="mk-workspace">
                <div className="mk-notice">
                    Marketing services are unavailable until live integration
                    has been verified.
                </div>
            </section>
        );
    }

    return (
        <main className="mk-workspace">
            <header className="mk-hero">
                <div>
                    <span className="mk-eyebrow">MARKETING & COMMUNICATIONS</span>
                    <h1>{titles[module]}</h1>
                    <p>Manage meaningful communications across the ECCOMIIMOS brand.</p>
                </div>

                {['campaigns', 'newsletters', 'templates'].includes(module) && (
                    <button
                        className="mk-gold"
                        onClick={() => {
                            setSelected(null);
                            setEditor({ initial: null });
                        }}
                    >
                        <Plus size={18} />
                        Create {module === 'templates' ? 'template' : kind}
                    </button>
                )}

                {module === 'overview' && (
                    <Link className="mk-gold" to="/campaigns">
                        <Megaphone size={18} /> Manage campaigns
                    </Link>
                )}
            </header>

            <div className="mk-notice">
                <ShieldCheck size={20} />
                <div>
                    <strong>Development preview</strong>
                    <span>
                        All records are synthetic. Changes are temporary.
                        Live email delivery and consent mutations are disabled.
                    </span>
                </div>
            </div>

            {deleteId && (
                <section
                    className="mk-panel mk-delete-confirmation"
                    aria-label="Confirm draft deletion"
                >
                    <h2>Delete this draft?</h2>

                    <p>
                        This removes the preview {kind}.
                        Shared email templates will be preserved.
                    </p>

                    <div className="mk-actions">
                        <button
                            type="button"
                            className="mk-delete-button"
                            onClick={() => {
                                const error = marketing.deleteDraft(deleteId);

                                notify(error, 'Draft deleted.');

                                if (!error) {
                                    setDeleteId(null);
                                    setSelected(null);
                                    closeEditor();
                                }
                            }}
                        >
                            Confirm deletion
                        </button>

                        <button
                            type="button"
                            onClick={() => setDeleteId(null)}
                        >
                            Keep draft
                        </button>
                    </div>
                </section>
            )}

            {message && (
                <div className="mk-message" role="status">
                    <span>{message}</span>
                    <button onClick={() => setMessage('')} aria-label="Dismiss message">
                        <X size={17} />
                    </button>
                </div>
            )}

            {editor && module === 'templates' && (
                <MarketingTemplateEditor
                    key={editor.initial?.id || 'new-template'}
                    initial={editor.initial}
                    onSave={marketing.saveTemplate}
                    onClose={closeEditor}
                />
            )}

            {editor && ['campaigns', 'newsletters'].includes(module) && (
                <MarketingCampaignEditor
                    key={editor.initial?.id || 'new-campaign'}
                    initial={editor.initial}
                    kind={kind}
                    onClose={closeEditor}
                />
            )}

            {module === 'overview' && (
                <>
                    <div className="mk-stats">
                        <Stat label="Eligible subscribers" value={eligible.length} icon={Users} />
                        <Stat label="Total campaigns" value={data.campaigns.length} icon={Megaphone} />
                        <Stat label="Email templates" value={data.templates.length} icon={FileText} />
                        <Stat
                            label="Delivery rate"
                            value={percentage(delivered.length, data.deliveries.length)}
                            icon={MailCheck}
                        />
                    </div>

                    <section className="mk-panel">
                        <div className="mk-panel-header">
                            <h2>Marketing workspaces</h2>
                        </div>

                        <div className="mk-creation-shortcuts">
                            <Link
                                className="mk-primary"
                                to="/campaigns?create=1"
                            >
                                <Plus size={18} /> Create campaign
                            </Link>

                            <Link
                                className="mk-primary"
                                to="/newsletters?create=1"
                            >
                                <Plus size={18} /> Create newsletter
                            </Link>

                            <Link
                                className="mk-secondary"
                                to="/email-templates?create=1"
                            >
                                <Plus size={18} /> Create template
                            </Link>
                        </div>

                        <div className="mk-quick-grid">
                            {[
                                ['/campaigns', 'Campaigns', Megaphone],
                                ['/newsletters', 'Newsletters', Mail],
                                ['/subscribers', 'Subscribers', Users],
                                ['/email-templates', 'Email templates', FileText],
                                ['/campaign-analytics', 'Analytics', BarChart3],
                                ['/notifications', 'Notifications', Bell],
                            ].map(([path, label, Icon]) => (
                                <Link className="mk-quick-link" key={path} to={path}>
                                    <Icon size={25} />
                                    <strong>{label}</strong>
                                    <span>Open workspace</span>
                                </Link>
                            ))}
                        </div>
                    </section>

                    <section className="mk-panel">
                        <div className="mk-panel-header"><h2>Recent campaigns</h2></div>

                        <DataTable
                            columns={['Campaign', 'Type', 'Status']}
                            rows={data.campaigns.slice(-5).reverse().map(item => ({
                                id: item.id,
                                cells: [item.name, item.kind, <Status value={item.status} />],
                            }))}
                        />
                    </section>
                </>
            )}

            {['campaigns', 'newsletters'].includes(module) && (
                <section className="mk-panel">
                                        <div className="mk-panel-header">
                        <div>
                            <span className="mk-eyebrow">
                                COMMUNICATIONS DIRECTORY
                            </span>

                            <h2>{titles[module]} directory</h2>
                        </div>

                        <button
                            type="button"
                            className="mk-primary mk-create-button"
                            onClick={() => openCreationStudio()}
                        >
                            <Plus size={18} />
                            {module === 'newsletters'
                                ? 'Create newsletter'
                                : 'Create campaign'}
                        </button>
                    </div>

                    <div className="mk-directory-summary">
                        {['draft', 'scheduled', 'completed', 'cancelled'].map(
                            status => (
                                <article key={status}>
                                    <span>{status}</span>

                                    <strong>
                                        {data.campaigns.filter(
                                            item =>
                                                item.kind === kind &&
                                                item.status === status
                                        ).length}
                                    </strong>
                                </article>
                            )
                        )}
                    </div>

                    {toolbar(['draft', 'scheduled', 'completed', 'cancelled'])}

                    <DataTable
                        columns={['Name', 'Audience', 'Status', 'Schedule (EAT)', 'Actions']}
                        rows={data.campaigns
                            .filter(item =>
                                item.kind === kind &&
                                matches(item) &&
                                (filter === 'all' || item.status === filter)
                            )
                            .map(item => ({
                                id: item.id,
                                cells: [
                                    <strong>{item.name}</strong>,
                                    eligibleSubscribers(
                                        data.subscribers,
                                        data.suppressions,
                                        item.audience
                                    ).length + ' currently eligible',
                                    <Status value={item.status} />,
                                    marketingDate(item.scheduledAt),
                                    <div className="mk-actions">
                                        <button
                                            title="Preview"
                                            aria-label={`Preview ${item.name}`}
                                            onClick={() => setSelected(item)}
                                        >
                                            <Eye size={16} />
                                        </button>

                                        {item.status === 'draft' && (
                                            <>
                                                <button
                                                    title="Edit"
                                                    aria-label={`Edit ${item.name}`}
                                                    onClick={() => openCreationStudio(item)}
                                                >
                                                    <Pencil size={16} />
                                                </button>

                                                <button
                                                    title="Schedule preview"
                                                    aria-label={`Schedule ${item.name}`}
                                                    onClick={() => setScheduleId(item.id)}
                                                >
                                                    <CalendarClock size={16} />
                                                </button>
                                            </>
                                        )}

                                        <button
                                            title="Duplicate"
                                            aria-label={`Duplicate ${item.name}`}
                                            onClick={() => notify(
                                                marketing.duplicateCampaign(item.id),
                                                'Campaign duplicated.'
                                            )}
                                        >
                                            <Copy size={16} />
                                        </button>

                                        {item.status === 'draft' && (
                                            <button
                                                type="button"
                                                className="mk-delete-button"
                                                onClick={() => setDeleteId(item.id)}
                                                aria-label={`Delete ${item.name}`}
                                            >
                                                Delete draft
                                            </button>
                                        )}

                                        {['draft', 'scheduled'].includes(item.status) && (
                                            <button
                                                title="Cancel campaign"
                                                aria-label={`Cancel ${item.name}`}
                                                onClick={() => setCancelId(item.id)}
                                            >
                                                <X size={16} />
                                            </button>
                                        )}
                                    </div>,
                                ],
                            }))}
                    />

                    {scheduleId && (
                        <form className="mk-inline-form" onSubmit={scheduleSelected}>
                            <h3>Schedule preview campaign</h3>

                            <label>
                                East Africa Time (UTC+3)
                                <input
                                    type="datetime-local"
                                    required
                                    value={schedule}
                                    onChange={event => setSchedule(event.target.value)}
                                />
                            </label>

                            <p>No actual delivery job will be created.</p>

                            <div className="mk-actions">
                                <button className="mk-primary" type="submit">
                                    Save preview schedule
                                </button>

                                <button
                                    className="mk-secondary"
                                    type="button"
                                    onClick={() => setScheduleId(null)}
                                >
                                    Close
                                </button>
                            </div>
                        </form>
                    )}

                    {cancelId && (
                        <div className="mk-inline-form">
                            <h3>Cancel this preview campaign?</h3>

                            <div className="mk-actions">
                                <button
                                    className="mk-primary"
                                    onClick={() => {
                                        notify(
                                            marketing.cancelCampaign(cancelId),
                                            'Preview campaign cancelled.'
                                        );
                                        setCancelId(null);
                                    }}
                                >
                                    Confirm cancellation
                                </button>

                                <button
                                    className="mk-secondary"
                                    onClick={() => setCancelId(null)}
                                >
                                    Keep campaign
                                </button>
                            </div>
                        </div>
                    )}

                    {selected && (
                        <div className="mk-selected">
                            <div className="mk-panel-header">
                                <h3>{selected.name}</h3>
                                <button onClick={() => setSelected(null)}>Close</button>
                            </div>

                            <MarketingEmailPreview template={
                                data.templates.find(item => item.id === selected.templateId)
                            } />
                        </div>
                    )}
                </section>
            )}

            {module === 'templates' && (
                <section className="mk-panel">
                    <div className="mk-panel-header"><h2>Reusable email templates</h2></div>

                    {toolbar()}

                    <div className="mk-template-grid">
                        {data.templates.filter(matches).map(item => (
                            <article className="mk-template-card" key={item.id}>
                                <div className="mk-template-art">
                                    <Mail size={38} />
                                    <span>ECCOMIIMOS</span>
                                </div>

                                <div className="mk-template-content">
                                    <h3>{item.name}</h3>
                                    <p>{item.subject}</p>
                                    <small>{item.blocks.length} content blocks</small>

                                    <div className="mk-actions">
                                        <button onClick={() => setSelected(item)}>
                                            <Eye size={15} /> Preview
                                        </button>

                                        <button onClick={() => setEditor({ initial: item })}>
                                            <Pencil size={15} /> Edit
                                        </button>

                                        <button onClick={() => setEditor({
                                            initial: {
                                                ...structuredClone(item),
                                                id: '',
                                                name: `${item.name.slice(0, 140)} - copy`,
                                                blocks: item.blocks.map(block => ({
                                                    ...block,
                                                    id: marketingId(),
                                                })),
                                            },
                                        })}>
                                            <Copy size={15} /> Duplicate
                                        </button>
                                    </div>
                                </div>
                            </article>
                        ))}
                    </div>

                    {selected && (
                        <div className="mk-selected">
                            <div className="mk-panel-header">
                                <h3>{selected.name}</h3>
                                <button onClick={() => setSelected(null)}>Close</button>
                            </div>

                            <MarketingEmailPreview template={selected} />
                        </div>
                    )}
                </section>
            )}

            {module === 'subscribers' && (
                <section className="mk-panel">
                    <div className="mk-panel-header"><h2>Subscriber directory</h2></div>

                    {toolbar(['confirmed', 'pending', 'unsubscribed'])}

                    <DataTable
                        columns={['Subscriber', 'Email', 'Status', 'Consent', 'Eligible', 'Actions']}
                        rows={data.subscribers
                            .filter(item => matches(item) && (
                                filter === 'all' || item.status === filter
                            ))
                            .map(item => ({
                                id: item.id,
                                cells: [
                                    item.name,
                                    item.email,
                                    <Status value={item.status} />,
                                    item.consent ? 'Recorded' : 'Not granted',
                                    eligible.some(record => record.id === item.id) ? 'Yes' : 'No',
                                    <button onClick={() => setSelected(item)}>Inspect</button>,
                                ],
                            }))}
                    />

                    {selected && (
                        <div className="mk-inline-form">
                            <h3>{selected.name}</h3>
                            <p>Email: {selected.email}</p>
                            <p>Interest: {selected.interest}</p>
                            <p>Consent: {selected.consent ? 'Recorded' : 'Not granted'}</p>
                            <p>Administrative consent overrides are unavailable.</p>
                            <button onClick={() => setSelected(null)}>Close</button>
                        </div>
                    )}
                </section>
            )}

            {module === 'segments' && (
                <div className="mk-template-grid">
                    {audienceTypes.map(([value, label]) => {
                        const recipients = eligibleSubscribers(
                            data.subscribers,
                            data.suppressions,
                            value
                        );

                        return (
                            <article className="mk-panel mk-segment" key={value}>
                                <Users size={30} />
                                <h2>{label}</h2>
                                <strong>{recipients.length}</strong>
                                <p>Eligible recipients</p>

                                <Status value={
                                    value === 'confirmed_subscribers'
                                        ? 'supported'
                                        : 'preview-only'
                                } />

                                <button onClick={() => setSelected({ label, recipients })}>
                                    Inspect audience
                                </button>
                            </article>
                        );
                    })}

                    {selected && (
                        <section className="mk-panel">
                            <h2>{selected.label}</h2>

                            <DataTable
                                columns={['Subscriber', 'Email']}
                                rows={selected.recipients.map(item => ({
                                    id: item.id,
                                    cells: [item.name, item.email],
                                }))}
                            />

                            <button onClick={() => setSelected(null)}>Close</button>
                        </section>
                    )}
                </div>
            )}

            {module === 'notifications' && (
                <section className="mk-panel">
                    <div className="mk-panel-header">
                        <h2>Notification inbox</h2>
                        <span>{data.notifications.filter(item => !item.read).length} unread</span>
                    </div>

                    {data.notifications.map(item => (
                        <article className="mk-notification" key={item.id}>
                            <div className="mk-stat-icon"><Bell size={20} /></div>

                            <div>
                                <h3>{item.title}</h3>
                                <p>{item.message}</p>
                                <Status value={item.read ? 'read' : 'unread'} />
                            </div>

                            <div className="mk-actions">
                                {!item.read && (
                                    <button onClick={() => marketing.markNotification(item.id)}>
                                        <Check size={16} /> Mark read
                                    </button>
                                )}

                                <button onClick={() => marketing.dismissNotification(item.id)}>
                                    Dismiss
                                </button>
                            </div>
                        </article>
                    ))}

                    {!data.notifications.length && (
                        <div className="mk-empty">No notifications.</div>
                    )}
                </section>
            )}

            {module === 'deliveries' && (
                <section className="mk-panel">
                    <div className="mk-panel-header"><h2>Delivery history</h2></div>

                    {toolbar(['delivered', 'failed', 'queued'])}

                    <DataTable
                        columns={['Recipient', 'Campaign', 'Status', 'Attempts', 'Actions']}
                        rows={data.deliveries
                            .filter(item => matches(item) && (
                                filter === 'all' || item.status === filter
                            ))
                            .map(item => ({
                                id: item.id,
                                cells: [
                                    item.recipient,
                                    data.campaigns.find(record => record.id === item.campaignId)?.name || '-',
                                    <Status value={item.status} />,
                                    item.attempts,
                                    <button onClick={() => setSelected(item)}>Inspect</button>,
                                ],
                            }))}
                    />

                    {selected && (
                        <div className="mk-inline-form">
                            <h3>Illustrative delivery details</h3>
                            <p>Recipient: {selected.recipient}</p>
                            <p>Status: {selected.status}</p>
                            <p>Attempts: {selected.attempts}</p>
                            <p>Provider attempt records are not connected.</p>
                            <button onClick={() => setSelected(null)}>Close</button>
                        </div>
                    )}
                </section>
            )}

            {module === 'suppressions' && (
                <section className="mk-panel">
                    <div className="mk-panel-header"><h2>Suppression register</h2></div>

                    <p className="mk-muted">
                        Suppressed recipients are excluded from every preview audience.
                        Administrative release and consent overrides are disabled.
                    </p>

                    <DataTable
                        columns={['Subscriber', 'Reason', 'Status']}
                        rows={data.suppressions.map(item => ({
                            id: item.id,
                            cells: [
                                data.subscribers.find(record => record.id === item.subscriberId)?.email || '-',
                                item.reason,
                                <Status value={item.active ? 'suppressed' : 'inactive'} />,
                            ],
                        }))}
                    />
                </section>
            )}

            {module === 'analytics' && (
                <>
                    <div className="mk-stats">
                        <Stat label="Delivered" value={delivered.length} icon={MailCheck} />
                        <Stat label="Open rate" value={percentage(opened.length, delivered.length)} icon={Mail} />
                        <Stat label="Click rate" value={percentage(clicked.length, delivered.length)} icon={BarChart3} />
                        <Stat label="Eligible audience" value={eligible.length} icon={Users} />
                    </div>

                    <section className="mk-panel">
                        <div className="mk-panel-header"><h2>Engagement performance</h2></div>

                        <div className="mk-bars">
                            {[
                                ['Delivered', delivered.length],
                                ['Opened', opened.length],
                                ['Clicked', clicked.length],
                            ].map(([label, count]) => (
                                <div className="mk-bar-row" key={label}>
                                    <div><strong>{label}</strong><span>{count}</span></div>

                                    <div className="mk-bar-track">
                                        <div style={{
                                            width: percentage(count, data.deliveries.length),
                                        }} />
                                    </div>
                                </div>
                            ))}
                        </div>
                    </section>

                    <section className="mk-panel">
                        <div className="mk-panel-header"><h2>Campaign performance</h2></div>

                        <DataTable
                            columns={['Campaign', 'Delivered', 'Opened', 'Clicked']}
                            rows={data.campaigns.map(item => {
                                const records = delivered.filter(
                                    record => record.campaignId === item.id
                                );

                                return {
                                    id: item.id,
                                    cells: [
                                        item.name,
                                        records.length,
                                        records.filter(record => record.opened).length,
                                        records.filter(record => record.clicked).length,
                                    ],
                                };
                            })}
                        />
                    </section>
                </>
            )}
        </main>
    );
}