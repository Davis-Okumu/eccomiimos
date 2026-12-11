import { Link } from 'react-router-dom';
import {
    useRef,
    useState,
} from 'react';

import {
    authenticationController,
} from './auth.runtime.js';

import {
    queryClient,
} from '../../api/query.client.js';

import './AuthenticationWorkspace.css';

const descriptions = {
    password_change:
        'Change your password before continuing.',
    mfa_verification:
        'Verify your identity using an authenticator or recovery code.',
    email_verification:
        'Verify your registered email address.',
};

function Field({
    name,
    label,
    type = 'text',
    autoComplete = 'off',
    required = true,
    maxLength = 1024,
    inputMode,
    pattern,
}) {
    return (
        <label className="ecc-auth-field">
            <span>{label}</span>

            <input
                name={name}
                type={type}
                autoComplete={autoComplete}
                required={required}
                maxLength={maxLength}
                inputMode={inputMode}
                pattern={pattern}
            />
        </label>
    );
}

const read = (form, name) =>
    String(form.get(name) ?? '');

function PasswordField({
    name = 'currentPassword',
    label = 'Current password',
    fresh = false,
}) {
    return (
        <Field
            name={name}
            label={label}
            type="password"
            autoComplete={
                fresh
                    ? 'new-password'
                    : 'current-password'
            }
        />
    );
}

function CodeField({
    required = true,
}) {
    return (
        <Field
            name="code"
            label="Six-digit authentication code"
            autoComplete="one-time-code"
            inputMode="numeric"
            maxLength={6}
            pattern="[0-9]{6}"
            required={required}
        />
    );
}

export default function AuthenticationWorkspace({
    auth,
    mode = 'login',
}) {
    const [message, setMessage] = useState('');
    const [working, setWorking] = useState(false);
    const [enrollment, setEnrollment] = useState(null);
    const [verification, setVerification] =
        useState(null);

    const [recoveryCodes, setRecoveryCodes] =
        useState(null);

    const [loginMode, setLoginMode] = useState(mode);
    const [useRecoveryCode, setUseRecoveryCode] =
        useState(false);

    const lock = useRef(false);

    const status = auth.session.status;

    const requirements =
        auth.session.requirements ?? [];

    const busy = working || status === 'busy';

    async function run(action) {
        if (
            !auth.authenticationEnabled ||
            lock.current
        ) {
            return;
        }

        lock.current = true;

        setWorking(true);
        setMessage('');

        try {
            await action();
        } catch {
            setMessage(
                'The operation could not be completed. Please try again.',
            );
        } finally {
            lock.current = false;
            setWorking(false);
        }
    }

    function submit(action) {
        return event => {
            event.preventDefault();

            if (
                !auth.authenticationEnabled ||
                lock.current
            ) {
                return;
            }

            const element = event.currentTarget;
            const form = new FormData(element);

            /*
             * Credentials are not retained in React state,
             * browser storage or logs.
             */
            element.reset();

            void run(() => action(form));
        };
    }

    async function security(operation, input = {}) {
        const result =
            await authenticationController
                .performSecurity(operation, input);

        if (
            result.state.status ===
            'unavailable'
        ) {
            setEnrollment(null);
            setVerification(null);

            setMessage(
                'The operation was not confirmed. Recheck your session before trying again.',
            );

            return null;
        }

        return result;
    }

    function signOut() {
        void run(async () => {
            setEnrollment(null);
            setVerification(null);
            setRecoveryCodes(null);

            const result = await auth.signOut();

            if (result.status !== 'anonymous') {
                setMessage(
                    'Sign-out was not confirmed. Recheck the session.',
                );
            }
        });
    }

    async function changePassword(form) {
        const newPassword = read(
            form,
            'newPassword',
        );

        if (
            newPassword !==
            read(form, 'confirmPassword')
        ) {
            setMessage('Passwords do not match.');
            return;
        }

        const result = await security(
            'changePassword',
            {
                currentPassword:
                    read(form, 'currentPassword'),
                newPassword,
                code: read(form, 'code') || undefined,
            },
        );

        if (result) {
            await queryClient.cancelQueries();
            queryClient.clear();

            setLoginMode('login');

            setMessage(
                'Password changed. Sign in again.',
            );
        }
    }

    async function beginEnrollment(form) {
        const result = await security(
            'beginMfaEnrollment',
            {
                currentPassword:
                    read(form, 'currentPassword'),
            },
        );

        if (result?.details) {
            setEnrollment(result.details);
        }
    }

    async function finishEnrollment(form) {
        if (!enrollment) return;

        const result = await security(
            'confirmMfaEnrollment',
            {
                challenge: enrollment.challenge,
                currentPassword:
                    read(form, 'currentPassword'),
                code: read(form, 'code'),
            },
        );

        if (result) {
            setEnrollment(null);

            setRecoveryCodes(
                result.details?.recoveryCodes ?? null,
            );
        }
    }

    async function requestVerification(resend = false) {
        const result = await security(
            resend
                ? 'resendEmailVerification'
                : 'requestEmailVerification',
        );

        if (result?.details) {
            setVerification(result.details);

            setMessage(
                'Verification requested. Check your registered email for instructions.',
            );
        }
    }

    if (!auth.authenticationEnabled) {
        return (
            <p role="status">
                Authentication is not available.
            </p>
        );
    }

    let content;

    if (recoveryCodes) {
        content = (
            <>
                <h3>Save your recovery codes</h3>

                <p>
                    Keep these codes in a secure,
                    private location. Do not share them.
                    They may not be displayed again.
                </p>

                <ul className="ecc-auth-recovery-codes">
                    {recoveryCodes.map(
                        (item, index) => (
                            <li key={index}>
                                <code>{item}</code>
                            </li>
                        ),
                    )}
                </ul>

                <button
                    type="button"
                    onClick={() =>
                        setRecoveryCodes(null)
                    }
                >
                    I have saved my codes
                </button>
            </>
        );
    } else if (busy) {
        content = (
            <p role="status">
                Processing your request…
            </p>
        );
    } else if (
        status === 'unknown' ||
        status === 'unavailable'
    ) {
        content = (
            <>
                <h3>Check your session</h3>

                <p>
                    Your authentication status
                    must be confirmed before continuing.
                </p>

                <button
                    type="button"
                    onClick={() =>
                        void run(auth.restoreSession)
                    }
                >
                    Recheck session
                </button>
            </>
        );
    } else if (status === 'restricted') {
        content = (
            <>
                <h3>Additional verification required</h3>

                <ul className="ecc-auth-requirements">
                    {requirements.map(item => (
                        <li key={item}>
                            {descriptions[item] ?? item}
                        </li>
                    ))}
                </ul>

                {requirements.includes(
                    'mfa_verification',
                ) && (
                    <div className="ecc-auth-section">
                        <h4>Verify authenticator</h4>

                        <form
                            onSubmit={submit(
                                async form => {
                                    const result =
                                        await security(
                                            'mfaChallenge',
                                            useRecoveryCode
                                                ? {
                                                    recoveryCode:
                                                        read(
                                                            form,
                                                            'recoveryCode',
                                                        ),
                                                }
                                                : {
                                                    code:
                                                        read(
                                                            form,
                                                            'code',
                                                        ),
                                                },
                                        );

                                    if (result) {
                                        setMessage(
                                            'Authenticator verified.',
                                        );
                                    }
                                },
                            )}
                        >
                            {useRecoveryCode ? (
                                <Field
                                    name="recoveryCode"
                                    label="Recovery code"
                                    maxLength={128}
                                />
                            ) : (
                                <CodeField />
                            )}

                            <button type="submit">
                                Verify
                            </button>

                            <button
                                type="button"
                                className="ecc-auth-secondary"
                                onClick={() =>
                                    setUseRecoveryCode(
                                        value => !value,
                                    )
                                }
                            >
                                {useRecoveryCode
                                    ? 'Use authenticator'
                                    : 'Use recovery code'}
                            </button>
                        </form>

                        <h4>
                            Set up an authenticator
                        </h4>

                        {!enrollment ? (
                            <form
                                onSubmit={submit(
                                    beginEnrollment,
                                )}
                            >
                                <PasswordField />

                                <button type="submit">
                                    Begin setup
                                </button>
                            </form>
                        ) : (
                            <>
                                <p>
                                    Add this setup key
                                    manually to your
                                    authenticator app.
                                </p>

                                <code className="ecc-auth-secret">
                                    {enrollment.secret}
                                </code>

                                <form
                                    onSubmit={submit(
                                        finishEnrollment,
                                    )}
                                >
                                    <PasswordField />
                                    <CodeField />

                                    <button type="submit">
                                        Confirm setup
                                    </button>

                                    <button
                                        type="button"
                                        className="ecc-auth-secondary"
                                        onClick={() =>
                                            setEnrollment(null)
                                        }
                                    >
                                        Cancel setup
                                    </button>
                                </form>
                            </>
                        )}
                    </div>
                )}

                {requirements.includes(
                    'email_verification',
                ) && (
                    <div className="ecc-auth-section">
                        <h4>Verify email</h4>

                        <button
                            type="button"
                            onClick={() =>
                                void run(() =>
                                    requestVerification(
                                        Boolean(verification),
                                    ),
                                )
                            }
                        >
                            {verification
                                ? 'Resend verification code'
                                : 'Request verification code'}
                        </button>

                        {verification && (
                            <form
                                onSubmit={submit(
                                    async form => {
                                        const result =
                                            await security(
                                                'confirmEmailVerification',
                                                {
                                                    challengeId:
                                                        verification.challengeId,
                                                    code:
                                                        read(
                                                            form,
                                                            'code',
                                                        ),
                                                },
                                            );

                                        if (result) {
                                            setVerification(null);

                                            setMessage(
                                                'Email verified.',
                                            );
                                        }
                                    },
                                )}
                            >
                                <CodeField />

                                <button type="submit">
                                    Confirm email
                                </button>
                            </form>
                        )}
                    </div>
                )}

                {requirements.includes(
                    'password_change',
                ) && (
                    <div className="ecc-auth-section">
                        <h4>Change password</h4>

                        <form
                            onSubmit={submit(
                                changePassword,
                            )}
                        >
                            <PasswordField />

                            <PasswordField
                                name="newPassword"
                                label="New password"
                                fresh
                            />

                            <PasswordField
                                name="confirmPassword"
                                label="Confirm new password"
                                fresh
                            />

                            <CodeField required={false} />

                            <button type="submit">
                                Change password
                            </button>
                        </form>
                    </div>
                )}

                <button
                    type="button"
                    className="ecc-auth-secondary"
                    onClick={signOut}
                >
                    Sign out
                </button>
            </>
        );
    } else if (status === 'authenticated') {
        content = (
            <>
                <h3>Identity verified</h3>

                <Link
                    to="/account"
                    className="ecc-auth-secondary"
                >
                    Continue to your workspace
                </Link>

                <p>
                    You are signed in and your
                    authentication requirements
                    have been satisfied.
                </p>

                <button
                    type="button"
                    className="ecc-auth-secondary"
                    onClick={signOut}
                >
                    Sign out
                </button>
            </>
        );
    } else if (loginMode === 'register') {
        content = (
            <p role="status">
                Online account registration is
                not available yet.
            </p>
        );
    } else if (loginMode === 'forgot') {
        content = (
            <>
                <h3>Recover your account</h3>

                <form
                    onSubmit={submit(async form => {
                        const result = await security(
                            'requestPasswordReset',
                            {
                                email: read(form, 'email'),
                            },
                        );

                        if (result) {
                            setMessage(
                                'If an eligible account exists, password reset instructions will be sent.',
                            );
                        }
                    })}
                >
                    <Field
                        name="email"
                        label="Email address"
                        type="email"
                        autoComplete="email"
                        maxLength={254}
                    />

                    <button type="submit">
                        Request reset instructions
                    </button>
                </form>

                <button
                    type="button"
                    className="ecc-auth-secondary"
                    onClick={() =>
                        setLoginMode('reset')
                    }
                >
                    I have a reset token
                </button>

                <button
                    type="button"
                    className="ecc-auth-secondary"
                    onClick={() =>
                        setLoginMode('login')
                    }
                >
                    Return to sign in
                </button>
            </>
        );
    } else if (loginMode === 'reset') {
        content = (
            <>
                <h3>Reset your password</h3>

                <form
                    onSubmit={submit(async form => {
                        const password =
                            read(form, 'password');

                        if (
                            password !==
                            read(form, 'confirmPassword')
                        ) {
                            setMessage(
                                'Passwords do not match.',
                            );

                            return;
                        }

                        const result = await security(
                            'confirmPasswordReset',
                            {
                                token: read(form, 'token'),
                                password,
                            },
                        );

                        if (result) {
                            await queryClient.cancelQueries();
                            queryClient.clear();

                            setLoginMode('login');

                            setMessage(
                                'Password reset successfully. Sign in again.',
                            );
                        }
                    })}
                >
                    <Field
                        name="token"
                        label="Password reset token"
                        type="password"
                        maxLength={43}
                    />

                    <PasswordField
                        name="password"
                        label="New password"
                        fresh
                    />

                    <PasswordField
                        name="confirmPassword"
                        label="Confirm new password"
                        fresh
                    />

                    <button type="submit">
                        Reset password
                    </button>
                </form>

                <button
                    type="button"
                    className="ecc-auth-secondary"
                    onClick={() =>
                        setLoginMode('login')
                    }
                >
                    Return to sign in
                </button>
            </>
        );
    } else {
        content = (
            <>
                <form
                    onSubmit={submit(async form => {
                        const result = await auth.signIn({
                            email: read(form, 'email'),
                            password: read(form, 'password'),
                        });

                        if (
                            ![
                                'authenticated',
                                'restricted',
                            ].includes(result.status)
                        ) {
                            setMessage(
                                'Sign-in was not confirmed. Check your session and credentials.',
                            );
                        }
                    })}
                >
                    <Field
                        name="email"
                        label="Email address"
                        type="email"
                        autoComplete="username"
                        maxLength={254}
                    />

                    <PasswordField
                        name="password"
                        label="Password"
                    />

                    <button type="submit">
                        Sign in
                    </button>
                </form>

                <button
                    type="button"
                    className="ecc-auth-secondary"
                    onClick={() =>
                        setLoginMode('forgot')
                    }
                >
                    Forgot your password?
                </button>
            </>
        );
    }

    return (
        <section
            className="ecc-auth-workspace"
            aria-busy={busy}
        >
            {message && (
                <p
                    className="ecc-auth-message"
                    role="status"
                >
                    {message}
                </p>
            )}

            {content}
        </section>
    );
}