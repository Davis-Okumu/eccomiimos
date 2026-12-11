import {
    useRef,
    useState,
} from 'react';

import {
    Link,
    useNavigate,
} from 'react-router-dom';

import {
    ShieldCheck,
    LogOut,
    RefreshCw,
    LockKeyhole,
} from 'lucide-react';

import './VerifiedWorkspace.css';

export default function VerifiedWorkspace({
    auth,
    actorType,
}) {
    const navigate = useNavigate();

    const [working, setWorking] =
        useState(false);

    const [message, setMessage] =
        useState('');

    const lock = useRef(false);

    const administrator =
        actorType === 'admin';

    async function perform(operation) {
        if (lock.current) return;

        lock.current = true;

        setWorking(true);
        setMessage('');

        try {
            if (operation === 'logout') {
                const result =
                    await auth.signOut();

                if (
                    result.status === 'anonymous'
                ) {
                    navigate('/login', {
                        replace: true,
                    });

                    return;
                }

                setMessage(
                    'Sign-out was not confirmed. Recheck your session.',
                );
            } else {
                const result =
                    await auth.restoreSession();

                if (
                    result.status !==
                    'authenticated'
                ) {
                    navigate('/login', {
                        replace: true,
                    });

                    return;
                }

                setMessage('Session verified.');
            }
        } catch {
            setMessage(
                'The operation could not be confirmed.',
            );
        } finally {
            lock.current = false;
            setWorking(false);
        }
    }

    return (
        <main className="ecc-verified-workspace">
            <div className="ecc-verified-header">
                <div>
                    <span className="ecc-verified-eyebrow">
                        ECCOMIIMOS
                    </span>

                    <h1>
                        {administrator
                            ? 'Administrator workspace'
                            : 'My account'}
                    </h1>

                    <p>
                        Your identity has been
                        verified by the authentication
                        service.
                    </p>
                </div>

                <span className="ecc-verified-status">
                    <ShieldCheck size={18} />

                    Verified session
                </span>
            </div>

            {message && (
                <p
                    role="status"
                    className="ecc-verified-notice"
                >
                    {message}
                </p>
            )}

            <section className="ecc-verified-card">
                <LockKeyhole size={26} />

                <h2>Secure account access</h2>

                <p>
                    Authentication requirements
                    have been satisfied.
                </p>

                <p>
                    Business modules are not connected
                    to this workspace yet. No preview
                    records are displayed as live data.
                </p>

                <dl className="ecc-verified-details">
                    <div>
                        <dt>Account type</dt>

                        <dd>
                            {administrator
                                ? 'Administrator'
                                : 'Customer'}
                        </dd>
                    </div>

                    <div>
                        <dt>Session status</dt>
                        <dd>Authenticated</dd>
                    </div>

                    <div>
                        <dt>Effective permissions</dt>

                        <dd>
                            {
                                auth.session.permissions
                                    ?.length ?? 0
                            }
                        </dd>
                    </div>
                </dl>
            </section>

            <section className="ecc-verified-actions">
                <button
                    type="button"
                    disabled={working}
                    onClick={() =>
                        void perform('restore')
                    }
                >
                    <RefreshCw size={17} />
                    Recheck session
                </button>

                <button
                    type="button"
                    disabled={working}
                    onClick={() =>
                        void perform('logout')
                    }
                >
                    <LogOut size={17} />
                    Sign out
                </button>

                {!administrator && (
                    <Link to="/">
                        Return to website
                    </Link>
                )}
            </section>
        </main>
    );
}