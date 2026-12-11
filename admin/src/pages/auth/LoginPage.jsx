import AuthenticationWorkspace from '../../features/auth/AuthenticationWorkspace.jsx';
import { useEffect } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';

import {
    ArrowRight,
    LockKeyhole,
    ShieldCheck,
    Building2,
} from 'lucide-react';

import Brand from '../../components/common/Brand.jsx';
import { useAuth } from '../../hooks/useAuth.js';

import './LoginPage.css';

export default function LoginPage() {
    const auth = useAuth();
    const navigate = useNavigate();

    useEffect(() => {
        document.title = 'Administrator Login | ECCOMIIMOS';
    }, []);

    if (auth.previewActive) {
        return <Navigate to="/" replace />;
    }

    function openPreview() {
        auth.enterPreview();
        navigate('/', { replace: true });
    }

    return (
        <main className="admin-login">
            <section className="admin-login__visual">
                <Brand light />

                <div className="admin-login__statement">
                    <span>REAL ESTATE & CONSTRUCTION</span>

                    <h1>
                        Exceptional properties.
                        <br />
                        Enduring foundations.
                    </h1>

                    <p>
                        A dedicated workspace for managing
                        properties, construction projects
                        and customer relationships.
                    </p>
                </div>

                <div className="admin-login__visual-footer">
                    <Building2 size={18} />
                    ECCOMIIMOS Management Workspace
                </div>
            </section>

            <section className="admin-login__panel">
                <div className="admin-login__form">
                    <div className="admin-login__lock">
                        <LockKeyhole size={27} strokeWidth={1.5} />
                    </div>

                    <span className="admin-login__eyebrow">
                        RESTRICTED ACCESS
                    </span>

                    <h2>Administrator sign in</h2>

                    <p className="admin-login__description">
                        Access the ECCOMIIMOS management workspace.
                    </p>

                    {auth.authenticationEnabled ? (
                        <AuthenticationWorkspace
                            auth={auth}
                            mode="login"
                        />
                    ) : (
                        <>
                    <form
                        onSubmit={event => event.preventDefault()}
                    >
                        <div className="admin-field">
                            <label htmlFor="admin-email">
                                Email address
                            </label>

                            <input
                                id="admin-email"
                                type="email"
                                placeholder="Administrator email"
                                autoComplete="username"
                                disabled
                            />
                        </div>

                        <div className="admin-field">
                            <label htmlFor="admin-password">
                                Password
                            </label>

                            <input
                                id="admin-password"
                                type="password"
                                placeholder="Enter your password"
                                autoComplete="current-password"
                                disabled
                            />
                        </div>

                        <button
                            className="admin-button admin-button--primary"
                            type="submit"
                            disabled
                        >
                            Sign in
                            <ArrowRight size={17} />
                        </button>
                    </form>

                    <div className="admin-login__notice">
                        <ShieldCheck size={20} />

                        <p>
                            Live authentication is not connected.
                            Credential entry is disabled.
                        </p>
                    </div>

                        </>
                    )}

                    {auth.canEnterPreview && (
                        <div className="admin-login__preview">
                            <p>
                                Development preview contains no
                                private business records.
                            </p>

                            <button
                                type="button"
                                className="admin-button admin-button--secondary"
                                onClick={openPreview}
                            >
                                Open dashboard preview
                                <ArrowRight size={17} />
                            </button>
                        </div>
                    )}
                </div>

                <footer>
                    ECCOMIIMOS - Administration
                </footer>
            </section>
        </main>
    );
}
