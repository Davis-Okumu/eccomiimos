import {
    useCustomerAuth,
} from '../../hooks/useCustomerAuth.js';

import AuthenticationWorkspace
    from '../../features/auth/AuthenticationWorkspace.jsx';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
    ArrowRight,
    Eye,
    EyeOff,
    Info,
} from 'lucide-react';

import {
    accountPreviewEnabled,
    authenticationNotice,
} from '../../features/auth/auth-preview.js';

import './AuthForm.css';

const configurations = {
    login: {
        button: 'Sign in',
        fields: [
            ['email', 'Email address', 'email', 'email'],
            ['password', 'Password', 'password', 'current-password'],
        ],
    },
    register: {
        button: 'Create account',
        fields: [
            ['firstName', 'First name', 'text', 'given-name'],
            ['lastName', 'Last name', 'text', 'family-name'],
            ['email', 'Email address', 'email', 'email'],
            ['password', 'Password', 'password', 'new-password'],
            ['confirmPassword', 'Confirm password', 'password', 'new-password'],
        ],
    },
    forgot: {
        button: 'Send reset instructions',
        fields: [
            ['email', 'Email address', 'email', 'email'],
        ],
    },
    reset: {
        button: 'Reset password',
        fields: [
            ['password', 'New password', 'password', 'new-password'],
            ['confirmPassword', 'Confirm new password', 'password', 'new-password'],
        ],
    },
};

function PreviewAuthForm({ mode }) {
    const configuration = configurations[mode];
    const [visible, setVisible] = useState({});

    return (
        <div className="auth-form-wrapper">
            <div className="auth-form-notice" role="status">
                <Info size={20} />
                <div>
                    <strong>
                        {accountPreviewEnabled
                            ? 'Development preview'
                            : 'Authentication unavailable'}
                    </strong>

                    <p>{authenticationNotice}</p>
                </div>
            </div>

            <form
                className="auth-form"
                onSubmit={event => event.preventDefault()}
            >
                <fieldset disabled>
                    {configuration.fields.map(
                        ([name, label, type, autoComplete]) => (
                            <div className="auth-field" key={name}>
                                <label htmlFor={`auth-${name}`}>
                                    {label}
                                </label>

                                <div className="auth-field__input">
                                    <input
                                        id={`auth-${name}`}
                                        name={name}
                                        type={
                                            type === 'password' && visible[name]
                                                ? 'text'
                                                : type
                                        }
                                        autoComplete={autoComplete}
                                        required
                                        placeholder={
                                            type === 'password'
                                                ? 'Enter password'
                                                : label
                                        }
                                    />

                                    {type === 'password' && (
                                        <button
                                            type="button"
                                            aria-label={
                                                visible[name]
                                                    ? 'Hide password'
                                                    : 'Show password'
                                            }
                                            onClick={() =>
                                                setVisible(previous => ({
                                                    ...previous,
                                                    [name]: !previous[name],
                                                }))
                                            }
                                        >
                                            {visible[name]
                                                ? <EyeOff size={18} />
                                                : <Eye size={18} />}
                                        </button>
                                    )}
                                </div>
                            </div>
                        ),
                    )}

                    {mode === 'register' && (
                        <label className="auth-form__consent">
                            <input type="checkbox" required />
                            <span>
                                I accept the terms and privacy policy.
                            </span>
                        </label>
                    )}

                    <button
                        className="auth-form__submit"
                        type="submit"
                    >
                        {configuration.button}
                        <ArrowRight size={18} />
                    </button>
                </fieldset>

                {mode === 'login' && (
                    <Link
                        className="auth-form__forgot"
                        to="/forgot-password"
                    >
                        Forgot your password?
                    </Link>
                )}
            </form>

            {accountPreviewEnabled && (
                <Link
                    to="/account"
                    className="auth-preview-link"
                >
                    Explore customer dashboard preview
                    <ArrowRight size={17} />
                </Link>
            )}
        </div>
    );
}


export default function AuthForm({ mode }) {
    const auth = useCustomerAuth();

    if (
        !auth.authenticationEnabled ||
        mode === 'register'
    ) {
        return <PreviewAuthForm mode={mode} />;
    }

    return (
        <AuthenticationWorkspace
            key={mode}
            auth={auth}
            mode={mode}
        />
    );
}