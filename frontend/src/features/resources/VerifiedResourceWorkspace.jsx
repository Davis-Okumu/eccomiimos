import SpecializedWorkspace from './SpecializedWorkspace.jsx';

import {
    useEffect,
    useRef,
    useState,
} from 'react';

import {
    Link,
    NavLink,
    useLocation,
    useNavigate,
} from 'react-router-dom';

import {
    ShieldCheck,
    RefreshCw,
    LogOut,
    Menu,
    LockKeyhole,
    ChevronLeft,
    ChevronRight,
} from 'lucide-react';

import VerifiedDashboardEntry
    from '../dashboard/VerifiedDashboardEntry.jsx';

import {
    resourceCatalogue,
} from './resource.catalogue.js';

import {
    authorizedResources,
    canAccessResource,
    resourceSessionKey,
} from './resource.contract.mjs';

import {
    resourceActor,
    resourceRoot,
    resourcesEnabled,
    readResource,
} from './resource.transport.js';

import './VerifiedResourceWorkspace.css';

function fieldLabel(value) {
    return value
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/^\w/, letter =>
            letter.toUpperCase(),
        );
}

function displayValue(value) {
    if (value === null || value === undefined) {
        return '-';
    }

    if (typeof value === 'boolean') {
        return value ? 'Yes' : 'No';
    }

    return String(value);
}

function ResourceRecords({
    descriptor,
    records,
}) {
    if (!records.length) {
        return (
            <div className="ers__notice">
                No records are available.
            </div>
        );
    }

    const fields = descriptor.fields.filter(field =>
        records.some(record =>
            Object.hasOwn(record, field),
        ),
    );

    if (!fields.length) {
        return (
            <div className="ers__notice">
                The available response does not contain
                displayable resource fields.
            </div>
        );
    }

    if (descriptor.kind === 'single') {
        return (
            <dl className="ers__profile">
                {fields.map(field => (
                    <div key={field}>
                        <dt>{fieldLabel(field)}</dt>

                        <dd>
                            {displayValue(records[0][field])}
                        </dd>
                    </div>
                ))}
            </dl>
        );
    }

    return (
        <div className="ers__table-scroll">
            <table className="ers__table">
                <thead>
                    <tr>
                        {fields.map(field => (
                            <th
                                key={field}
                                scope="col"
                            >
                                {fieldLabel(field)}
                            </th>
                        ))}
                    </tr>
                </thead>

                <tbody>
                    {records.map((record, index) => (
                        <tr
                            key={
                                record.publicId ??
                                `record-${index}`
                            }
                        >
                            {fields.map(field => (
                                <td key={field}>
                                    {displayValue(record[field])}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function ResourcePage({
    descriptor,
    session,
}) {
    const [page, setPage] = useState(1);
    const [revision, setRevision] = useState(0);

    const [state, setState] = useState({
        requestKey: null,
        status: 'loading',
        result: null,
    });

    const enabled = resourcesEnabled();

    const accessKey = resourceSessionKey(
        session,
        descriptor,
        resourceActor,
    );

    const requestKey = JSON.stringify([
        accessKey,
        page,
        revision,
    ]);

    useEffect(() => {
        if (!enabled || !accessKey) {
            return undefined;
        }

        const controller = new AbortController();

        let active = true;

        setState({
            requestKey,
            status: 'loading',
            result: null,
        });

        readResource({
            key: descriptor.key,
            session,
            page,
            signal: controller.signal,
        })
            .then(result => {
                if (!active || controller.signal.aborted) {
                    return;
                }

                setState({
                    requestKey,
                    status: 'ready',
                    result,
                });
            })
            .catch(() => {
                if (!active || controller.signal.aborted) {
                    return;
                }

                setState({
                    requestKey,
                    status: 'error',
                    result: null,
                });
            });

        return () => {
            active = false;
            controller.abort();
        };
    }, [requestKey, enabled, accessKey]);

    const current =
        state.requestKey === requestKey
            ? state
            : {
                status: 'loading',
                result: null,
            };

    const pagination =
        current.result?.pagination;

    return (
        <section className="ers__resource">
            <header className="ers__resource-header">
                <div>
                    <h1>{descriptor.label}</h1>

                    <p>
                        Authorized business records
                        from your account.
                    </p>
                </div>

                <button
                    type="button"
                    disabled={
                        !enabled ||
                        current.status === 'loading'
                    }
                    onClick={() =>
                        setRevision(value => value + 1)
                    }
                >
                    <RefreshCw size={17} />
                    Refresh
                </button>
            </header>

            {!enabled ? (
                <div className="ers__notice" role="status">
                    Live business integration is not
                    enabled. No records were requested.
                </div>
            ) : current.status === 'loading' ? (
                <div
                    className="ers__notice"
                    role="status"
                    aria-live="polite"
                >
                    Loading records...
                </div>
            ) : current.status === 'error' ? (
                <div className="ers__notice" role="alert">
                    Records could not be loaded.
                    Please try refreshing.
                </div>
            ) : (
                <>
                    {pagination && (
                        <p className="ers__count">
                            {pagination.total.toLocaleString('en-KE')}{' '}
                            records
                        </p>
                    )}

                    <ResourceRecords
                        descriptor={descriptor}
                        records={current.result.records}
                    />

                    {pagination &&
                     pagination.totalPages > 1 && (
                        <nav
                            className="ers__pagination"
                            aria-label="Resource pagination"
                        >
                            <button
                                type="button"
                                disabled={page <= 1}
                                onClick={() =>
                                    setPage(value => value - 1)
                                }
                            >
                                <ChevronLeft size={17} />
                                Previous
                            </button>

                            <span>
                                Page {page} of{' '}
                                {pagination.totalPages}
                            </span>

                            <button
                                type="button"
                                disabled={
                                    page >= pagination.totalPages ||
                                    page >= 10000
                                }
                                onClick={() =>
                                    setPage(value => value + 1)
                                }
                            >
                                Next
                                <ChevronRight size={17} />
                            </button>
                        </nav>
                    )}
                </>
            )}
        </section>
    );
}

function UnavailableResource() {
    return (
        <section className="ers__resource">
            <div className="ers__notice">
                <LockKeyhole size={25} />

                <h2>Resource unavailable</h2>

                <p>
                    This resource does not have a verified
                    connection for your current account.
                </p>

                <Link to={resourceRoot}>
                    Return to dashboard
                </Link>
            </div>
        </section>
    );
}

export default function VerifiedResourceWorkspace({
    auth,
    actorType,
}) {
    const navigate = useNavigate();
    const { pathname } = useLocation();

    const [expanded, setExpanded] = useState(false);
    const [working, setWorking] = useState(false);
    const [message, setMessage] = useState('');

    const operationLock = useRef(false);

    const session = auth.session;

    const permitted = authorizedResources(
        resourceCatalogue,
        session,
        resourceActor,
    );

    const path =
        pathname.replace(/\/+$/, '') || '/';

    const active = permitted.find(
        descriptor => descriptor.path === path,
    );

    useEffect(() => {
        setExpanded(false);
    }, [path]);

    async function signOut() {
        if (operationLock.current) {
            return;
        }

        operationLock.current = true;

        setWorking(true);
        setMessage('');

        try {
            const result = await auth.signOut();

            if (result?.status === 'anonymous') {
                navigate('/login', {
                    replace: true,
                });
            } else {
                setMessage(
                    'Sign-out could not be confirmed.',
                );
            }
        } catch {
            setMessage(
                'Sign-out could not be confirmed.',
            );
        } finally {
            operationLock.current = false;
            setWorking(false);
        }
    }

    if (
        actorType !== resourceActor ||
        auth.authenticationEnabled !== true ||
        session?.status !== 'authenticated' ||
        session?.isAuthenticated !== true ||
        session?.actor?.actorType !== actorType
    ) {
        return <UnavailableResource />;
    }

    return (
        <div className="ers">
            <header className="ers__header">
                <button
                    type="button"
                    className="ers__menu"
                    aria-expanded={expanded}
                    aria-label="Toggle workspace navigation"
                    onClick={() =>
                        setExpanded(value => !value)
                    }
                >
                    <Menu size={22} />
                </button>

                <Link
                    className="ers__brand"
                    to={resourceRoot}
                >
                    ECCOMIIMOS
                </Link>

                <span className="ers__session">
                    <ShieldCheck size={18} />
                    Verified session
                </span>

                <button
                    type="button"
                    disabled={working}
                    onClick={signOut}
                >
                    <LogOut size={17} />

                    {working
                        ? 'Signing out...'
                        : 'Sign out'}
                </button>
            </header>

            {message && (
                <p className="ers__notice" role="alert">
                    {message}
                </p>
            )}

            <div className="ers__layout">
                <aside
                    className={
                        expanded
                            ? 'ers__sidebar ers__sidebar--open'
                            : 'ers__sidebar'
                    }
                >
                    <p className="ers__sidebar-title">
                        {resourceActor === 'admin'
                            ? 'Administration'
                            : 'My account'}
                    </p>

                    <nav aria-label="Business workspace">
                        <NavLink
                            to={resourceRoot}
                            end
                        >
                            Dashboard
                        </NavLink>

                        {permitted.map(descriptor => (
                            <NavLink
                                key={descriptor.key}
                                to={descriptor.path}
                                end
                            >
                                {descriptor.label}
                            </NavLink>
                        ))}
                    </nav>

                    {resourceActor === 'client' && (
                        <Link
                            className="ers__website"
                            to="/"
                        >
                            Return to website
                        </Link>
                    )}
                </aside>

                <div className="ers__main">
                    {path === resourceRoot ? (
                        <VerifiedDashboardEntry
                            auth={auth}
                            actorType={actorType}
                        />
                    ) : active &&
                        canAccessResource(
                            active,
                            session,
                            resourceActor,
                        ) ? (
                        (
                            active.module === 'notifications' ||
                            (
                                resourceActor === 'client' &&
                                active.key === 'profile'
                            )
                        ) ? (
                            <SpecializedWorkspace
                                key={resourceSessionKey(
                                    session,
                                    active,
                                    resourceActor,
                                )}
                                descriptor={active}
                                session={session}
                            />
                        ) : (
                            <ResourcePage
                                key={resourceSessionKey(
                                    session,
                                    active,
                                    resourceActor,
                                )}
                                descriptor={active}
                                session={session}
                            />
                        )
                    ) : (
                        <UnavailableResource />
                    )}
                </div>
            </div>
        </div>
    );
}