import {
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';

import {
    Bell,
    RefreshCw,
    Check,
    UserRound,
    Save,
} from 'lucide-react';

import {
    resourcesEnabled,
    resourceActor,
} from './resource.transport.js';

import {
    createOperations,
} from './specialized.transport.js';

import './SpecializedWorkspace.css';

function useOperations(session) {
    const sessionRef = useRef(session);
    sessionRef.current = session;

    useEffect(() => () => {
        sessionRef.current = null;
    }, []);

    // Session changes are supplied through the trusted parent.
    useEffect(() => {
        sessionRef.current = session;
    }, [session]);

    return useMemo(
        () => createOperations(() => sessionRef.current),
        [],
    );
}

function NotificationInbox({ session }) {
    const operations = useOperations(session);

    const [cursor, setCursor] = useState(null);
    const [previous, setPrevious] = useState([]);
    const [revision, setRevision] = useState(0);

    const [result, setResult] = useState(null);
    const [loading, setLoading] = useState(true);
    const [working, setWorking] = useState(false);
    const [message, setMessage] = useState('');

    const lock = useRef(false);

    useEffect(() => {
        const controller = new AbortController();
        let active = true;

        setLoading(true);
        setResult(null);

        operations.listNotifications({
            cursor,
            signal: controller.signal,
        })
            .then(value => {
                if (active) {
                    setResult(value);
                    setLoading(false);
                }
            })
            .catch(() => {
                if (active && !controller.signal.aborted) {
                    setMessage('Notifications could not be loaded.');
                    setLoading(false);
                }
            });

        return () => {
            active = false;
            controller.abort();
        };
    }, [operations, cursor, revision]);

    async function markRead(publicId = null) {
        if (lock.current) return;

        lock.current = true;
        setWorking(true);
        setMessage('');

        try {
            if (publicId) {
                await operations.markNotificationRead(publicId);
            } else {
                await operations.markAllNotificationsRead();
            }

            setRevision(value => value + 1);
            setMessage('Notification status updated.');
        } catch {
            setMessage('The notification update could not be confirmed.');
        } finally {
            lock.current = false;
            setWorking(false);
        }
    }

    function next() {
        if (!result?.nextCursor) return;

        setPrevious(items => [...items, cursor]);
        setCursor(result.nextCursor);
    }

    function back() {
        if (!previous.length) return;

        setCursor(previous[previous.length - 1]);
        setPrevious(items => items.slice(0, -1));
    }

    return (
        <section className="esw">
            <header className="esw__header">
                <div>
                    <h1><Bell size={25} /> Notifications</h1>
                    <p>Your personal notification inbox.</p>
                </div>

                <div className="esw__actions">
                    <button
                        type="button"
                        disabled={working || loading}
                        onClick={() => markRead()}
                    >
                        <Check size={17} />
                        Mark all as read
                    </button>

                    <button
                        type="button"
                        disabled={working || loading}
                        onClick={() => {
                            setMessage('');
                            setRevision(value => value + 1);
                        }}
                    >
                        <RefreshCw size={17} /> Refresh
                    </button>
                </div>
            </header>

            {message && <p role="status">{message}</p>}

            {loading ? (
                <p role="status">Loading notifications...</p>
            ) : result ? (
                <>
                    {!result.records.length && (
                        <p className="esw__card">
                            No notifications are available.
                        </p>
                    )}

                    {result.records.map(item => (
                        <article
                            key={item.publicId}
                            className={
                                item.readAt
                                    ? 'esw__card'
                                    : 'esw__card esw__card--unread'
                            }
                        >
                            <div className="esw__header">
                                <h2>{item.title}</h2>

                                <span>
                                    {item.readAt ? 'Read' : 'Unread'}
                                </span>
                            </div>

                            <p>{item.body}</p>

                            {item.createdAt && (
                                <small>{item.createdAt}</small>
                            )}

                            {!item.readAt && (
                                <button
                                    type="button"
                                    disabled={working}
                                    onClick={() =>
                                        markRead(item.publicId)
                                    }
                                >
                                    Mark as read
                                </button>
                            )}
                        </article>
                    ))}

                    <div className="esw__actions">
                        <button
                            type="button"
                            disabled={!previous.length || working}
                            onClick={back}
                        >
                            Previous
                        </button>

                        <button
                            type="button"
                            disabled={!result.nextCursor || working}
                            onClick={next}
                        >
                            Next
                        </button>
                    </div>
                </>
            ) : null}
        </section>
    );
}

const profileFields = [
    ['firstName', 'First name', 100, true],
    ['lastName', 'Last name', 100, true],
    ['phone', 'Phone number', 32, false],
    ['companyName', 'Company name', 200, false],
];

function ProfileEditor({ session }) {
    const operations = useOperations(session);

    const [profile, setProfile] = useState(null);
    const [form, setForm] = useState(null);
    const [working, setWorking] = useState(false);
    const [message, setMessage] = useState('');
    const [revision, setRevision] = useState(0);

    const lock = useRef(false);

    useEffect(() => {
        const controller = new AbortController();
        let active = true;

        setProfile(null);
        setForm(null);

        operations.getProfile(controller.signal)
            .then(value => {
                if (!active) return;

                setProfile(value);

                setForm(Object.fromEntries(
                    profileFields.map(([field]) => [
                        field,
                        value[field] ?? '',
                    ]),
                ));
            })
            .catch(() => {
                if (active && !controller.signal.aborted) {
                    setMessage('Your profile could not be loaded.');
                }
            });

        return () => {
            active = false;
            controller.abort();
        };
    }, [operations, revision]);

    async function save(event) {
        event.preventDefault();

        if (lock.current || !profile || !form) return;

        const changes = {};

        for (const [field, , , required] of profileFields) {
            const value = form[field].trim();

            const normalized =
                !required && !value ? null : value;

            const original = profile[field] ?? null;

            if (normalized !== original) {
                changes[field] = normalized;
            }
        }

        if (!Object.keys(changes).length) {
            setMessage('No changes to save.');
            return;
        }

        lock.current = true;
        setWorking(true);
        setMessage('');

        try {
            await operations.updateProfile(changes);

            setMessage('Your profile has been updated.');
            setRevision(value => value + 1);
        } catch {
            setMessage('Your profile could not be updated.');
        } finally {
            lock.current = false;
            setWorking(false);
        }
    }

    return (
        <section className="esw">
            <header className="esw__header">
                <div>
                    <h1><UserRound size={25} /> My profile</h1>
                    <p>Manage your personal account information.</p>
                </div>

                <button
                    type="button"
                    disabled={working}
                    onClick={() =>
                        setRevision(value => value + 1)
                    }
                >
                    <RefreshCw size={17} /> Reload profile
                </button>
            </header>

            {message && <p role="status">{message}</p>}

            {profile && form ? (
                <form
                    className="esw__card esw__form"
                    onSubmit={save}
                >
                    <label>
                        Email address
                        <input
                            type="email"
                            value={profile.email ?? ''}
                            readOnly
                        />
                    </label>

                    {profileFields.map(
                        ([field, label, maxLength, required]) => (
                            <label key={field}>
                                {label}

                                <input
                                    value={form[field]}
                                    maxLength={maxLength}
                                    required={required}
                                    disabled={working}
                                    onChange={event =>
                                        setForm(current => ({
                                            ...current,
                                            [field]: event.target.value,
                                        }))
                                    }
                                />
                            </label>
                        ),
                    )}

                    <button type="submit" disabled={working}>
                        <Save size={17} />
                        {working ? 'Saving...' : 'Save changes'}
                    </button>
                </form>
            ) : (
                !message && <p role="status">Loading profile...</p>
            )}
        </section>
    );
}

export default function SpecializedWorkspace({
    descriptor,
    session,
}) {
    if (!resourcesEnabled()) {
        return (
            <section className="esw">
                <h1>{descriptor.label}</h1>

                <p className="esw__card">
                    This integration is not activated.
                    No business request has been made.
                </p>
            </section>
        );
    }

    if (
        descriptor.module === 'notifications' &&
        descriptor.personal === true
    ) {
        return <NotificationInbox session={session} />;
    }

    if (
        resourceActor === 'client' &&
        descriptor.key === 'profile'
    ) {
        return <ProfileEditor session={session} />;
    }

    return null;
}