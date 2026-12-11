import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import {
    Bell,
    CheckCheck,
    Check,
    Settings2,
    Trash2,
    ShieldCheck,
    Filter,
    Inbox,
    ArrowRight,
    Info,
} from 'lucide-react';

import {
    createNotificationPreview,
    createPreferencePreview,
    notificationLabel,
} from './notification.preview.js';

import {
    safeTargetPath,
    notificationTypes,
} from './notification-api.contract.js';

import './NotificationWorkspace.css';

function formatDate(value) {
    return new Intl.DateTimeFormat('en-KE', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Africa/Nairobi',
    }).format(new Date(value));
}

export default function NotificationWorkspace({
    previewEnabled = false,
}) {
    const [items, setItems] = useState(
        () => previewEnabled ? createNotificationPreview() : [],
    );

    const [preferences, setPreferences] = useState(
        createPreferencePreview,
    );

    const [tab, setTab] = useState('all');
    const [category, setCategory] = useState('all');
    const [showPreferences, setShowPreferences] = useState(false);

    const unreadCount = items.filter(item => !item.readAt).length;

    const visible = useMemo(
        () => items.filter(item => {
            const matchesTab =
                tab === 'all' ||
                (tab === 'unread' && !item.readAt) ||
                (tab === 'read' && Boolean(item.readAt));

            return matchesTab && (
                category === 'all' ||
                item.notificationType === category
            );
        }),
        [items, tab, category],
    );

    function markRead(publicId) {
        if (!previewEnabled) return;

        const timestamp = new Date().toISOString();

        setItems(current => current.map(item =>
            item.publicId === publicId
                ? {
                    ...item,
                    readAt: item.readAt || timestamp,
                }
                : item,
        ));
    }

    function markAllRead() {
        if (!previewEnabled) return;

        const timestamp = new Date().toISOString();

        setItems(current => current.map(item => ({
            ...item,
            readAt: item.readAt || timestamp,
        })));
    }

    function dismiss(publicId) {
        if (!previewEnabled) return;

        setItems(current => current.filter(
            item => item.publicId !== publicId,
        ));
    }

    function updatePreference(notificationType, enabled) {
        if (!previewEnabled) return;

        setPreferences(current => current.map(item =>
            item.notificationType === notificationType &&
            !item.mandatory
                ? { ...item, enabled }
                : item,
        ));
    }

    if (!previewEnabled) {
        return (
            <section className="enw">
                <header className="enw-heading">
                    <div>
                        <span className="enw-eyebrow">Your account</span>
                        <h2>Notifications</h2>
                        <p>Account notifications and activity updates.</p>
                    </div>
                </header>

                <div className="enw-empty">
                    <ShieldCheck size={36} />
                    <h3>Notification service unavailable</h3>
                    <p>
                        Secure account integration is required before
                        private notification records can be displayed.
                    </p>
                </div>
            </section>
        );
    }

    return (
        <section className="enw">
            <header className="enw-heading">
                <div>
                    <span className="enw-eyebrow">Stay informed</span>
                    <h2>Notifications</h2>
                    <p>
                        Manage updates, account activity and
                        notifications in one place.
                    </p>
                </div>

                <button
                    type="button"
                    className="enw-button"
                    onClick={() => setShowPreferences(value => !value)}
                    aria-expanded={showPreferences}
                >
                    <Settings2 size={17} />
                    {showPreferences ? 'Close preferences' : 'Preferences'}
                </button>
            </header>

            <div className="enw-preview">
                <Info size={18} />
                <span>
                    Development preview. These are example records.
                    Changes are temporary and no messages are sent.
                </span>
            </div>

            <div className="enw-stats">
                <div className="enw-stat">
                    <span><Bell size={18} /> Total notifications</span>
                    <strong>{items.length}</strong>
                </div>

                <div className="enw-stat">
                    <span><Inbox size={18} /> Unread</span>
                    <strong aria-live="polite">{unreadCount}</strong>
                </div>

                <div className="enw-stat">
                    <span><CheckCheck size={18} /> Read</span>
                    <strong>{items.length - unreadCount}</strong>
                </div>
            </div>

            {showPreferences && (
                <section className="enw-panel">
                    <div className="enw-panel-title">
                        <h3>Notification preferences</h3>
                        <p>
                            Choose which in-app categories you prefer.
                            Security notifications cannot be disabled.
                        </p>
                    </div>

                    <div className="enw-preferences">
                        {preferences.map(item => (
                            <label
                                key={item.notificationType}
                                className="enw-preference"
                            >
                                <span>
                                    <strong>
                                        {notificationLabel(item.notificationType)}
                                    </strong>

                                    {item.mandatory && (
                                        <small>Required for account security</small>
                                    )}
                                </span>

                                <input
                                    type="checkbox"
                                    checked={item.enabled}
                                    disabled={item.mandatory}
                                    onChange={event => updatePreference(
                                        item.notificationType,
                                        event.target.checked,
                                    )}
                                />
                            </label>
                        ))}
                    </div>

                    <div className="enw-preview">
                        <ShieldCheck size={18} />
                        Email and SMS consent is managed separately.
                        These controls do not authorize external delivery.
                    </div>
                </section>
            )}

            <section className="enw-panel">
                <div className="enw-toolbar">
                    <div className="enw-tabs">
                        {['all', 'unread', 'read'].map(value => (
                            <button
                                type="button"
                                key={value}
                                aria-pressed={tab === value}
                                className={tab === value ? 'is-active' : ''}
                                onClick={() => setTab(value)}
                            >
                                {notificationLabel(value)}
                                {value === 'unread' && ` (${unreadCount})`}
                            </button>
                        ))}
                    </div>

                    <div className="enw-actions">
                        <label className="enw-filter">
                            <Filter size={16} />

                            <select
                                aria-label="Notification category"
                                value={category}
                                onChange={event => setCategory(event.target.value)}
                            >
                                <option value="all">All categories</option>

                                {notificationTypes.map(type => (
                                    <option key={type} value={type}>
                                        {notificationLabel(type)}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <button
                            type="button"
                            className="enw-button"
                            disabled={!unreadCount}
                            onClick={markAllRead}
                        >
                            <CheckCheck size={17} />
                            Mark all as read
                        </button>
                    </div>
                </div>

                {visible.length === 0 ? (
                    <div className="enw-empty">
                        <Inbox size={38} />
                        <h3>You're all caught up</h3>
                        <p>No notifications match your current filters.</p>
                    </div>
                ) : (
                    <div className="enw-list">
                        {visible.map(item => {
                            const target = safeTargetPath(item.targetPath);

                            return (
                                <article
                                    key={item.publicId}
                                    className={`enw-item ${item.readAt ? '' : 'enw-unread'}`}
                                >
                                    <div className="enw-item-icon">
                                        {item.notificationType === 'security'
                                            ? <ShieldCheck size={21} />
                                            : <Bell size={21} />
                                        }
                                    </div>

                                    <div className="enw-item-content">
                                        <div className="enw-item-meta">
                                            <span className="enw-category">
                                                {notificationLabel(item.notificationType)}
                                            </span>

                                            {!item.readAt && (
                                                <span className="enw-dot-label">
                                                    <span className="enw-dot" />
                                                    Unread
                                                </span>
                                            )}

                                            <time dateTime={item.createdAt}>
                                                {formatDate(item.createdAt)}
                                            </time>
                                        </div>

                                        <h3>{item.title}</h3>
                                        <p>{item.body}</p>

                                        {target && (
                                            <Link
                                                className="enw-link"
                                                to={target}
                                                onClick={() => markRead(item.publicId)}
                                            >
                                                Open related section
                                                <ArrowRight size={15} />
                                            </Link>
                                        )}
                                    </div>

                                    <div className="enw-item-actions">
                                        {!item.readAt && (
                                            <button
                                                type="button"
                                                className="enw-icon-button"
                                                title="Mark as read"
                                                aria-label={`Mark ${item.title} as read`}
                                                onClick={() => markRead(item.publicId)}
                                            >
                                                <Check size={18} />
                                            </button>
                                        )}

                                        <button
                                            type="button"
                                            className="enw-icon-button"
                                            title="Dismiss notification"
                                            aria-label={`Dismiss ${item.title}`}
                                            onClick={() => dismiss(item.publicId)}
                                        >
                                            <Trash2 size={17} />
                                        </button>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                )}
            </section>
        </section>
    );
}