import {
    useEffect,
    useRef,
    useState,
} from 'react';

import { Link } from 'react-router-dom';

import {
    useCustomerAuth,
} from '../../hooks/useCustomerAuth.js';

import {
    loadRegistrationPolicy,
    submitRegistration,
} from './registration.api.js';

import './RegistrationForm.css';

function Input({
    label,
    name,
    type = 'text',
    autoComplete = 'off',
    required = true,
    maxLength,
    minLength,
    pattern,
}) {
    return (
        <label className="ecc-registration-field">
            <span>{label}</span>

            <input
                name={name}
                type={type}
                autoComplete={autoComplete}
                required={required}
                maxLength={maxLength}
                minLength={minLength}
                pattern={pattern}
            />
        </label>
    );
}

export default function RegistrationForm() {
    const auth = useCustomerAuth();

    const [policy, setPolicy] =
        useState(null);

    const [clientType, setClientType] =
        useState('individual');

    const [message, setMessage] =
        useState('');

    const [busy, setBusy] = useState(false);

    const [accepted, setAccepted] =
        useState(false);

    const [revision, setRevision] =
        useState(0);

    const submitting = useRef(false);

    const canRegister =
        auth.authenticationEnabled &&
        auth.session.status === 'anonymous';

    useEffect(() => {
        if (!canRegister) {
            setPolicy(null);
            return;
        }

        const controller = new AbortController();

        let active = true;

        setPolicy(null);

        loadRegistrationPolicy(
            controller.signal,
        ).then(result => {
            if (active) {
                setPolicy(result);
            }
        }).catch(() => {
            if (active) {
                setPolicy({ enabled: false });

                setMessage(
                    'Registration is currently unavailable.',
                );
            }
        });

        return () => {
            active = false;
            controller.abort();
        };
    }, [canRegister, revision]);

    async function handleSubmit(event) {
        event.preventDefault();

        if (
            !canRegister ||
            !policy?.enabled ||
            submitting.current ||
            accepted
        ) {
            return;
        }

        const form = event.currentTarget;

        const data = new FormData(form);

        const read = name =>
            String(data.get(name) ?? '');

        const password = read('password');

        setMessage('');

        if (
            password !==
            read('confirmPassword')
        ) {
            setMessage('Passwords do not match.');
            return;
        }

        if (
            new TextEncoder()
                .encode(password)
                .length > 1024
        ) {
            setMessage(
                'The password is too long.',
            );

            return;
        }

        const input = {
            firstName: read('firstName'),
            lastName: read('lastName'),
            email: read('email'),
            password,

            phone: read('phone'),

            clientType,

            companyName: read('companyName'),

            termsAccepted:
                data.get('termsAccepted') === 'on',

            privacyAccepted:
                data.get('privacyAccepted') === 'on',
        };

        if (
            !input.termsAccepted ||
            !input.privacyAccepted
        ) {
            setMessage(
                'Review and accept both legal documents.',
            );

            return;
        }

        submitting.current = true;
        setBusy(true);

        /*
         * Remove passwords from the form without
         * placing credentials in persistent storage.
         */
        form.elements.password.value = '';
        form.elements.confirmPassword.value = '';

        try {
            await submitRegistration({
                input,
                policy,
            });

            form.reset();

            setAccepted(true);
            setMessage('');
        } catch (error) {
            if (error.status === 409) {
                setPolicy(null);
                setRevision(value => value + 1);

                setMessage(
                    'Review the current legal documents before submitting again.',
                );
            } else if (error.status === 429) {
                setMessage(
                    'Too many attempts. Please try again later.',
                );
            } else if (
                error.status === 400 ||
                error.status === 422
            ) {
                setMessage(
                    'Review the information and choose a password that meets the requirements.',
                );
            } else {
                setMessage(
                    'Registration could not be confirmed. Please try again later.',
                );
            }
        } finally {
            submitting.current = false;
            setBusy(false);
        }
    }

    if (accepted) {
        return (
            <section className="ecc-registration">
                <h3>Registration request received</h3>

                <p>
                    If your registration is eligible,
                    you can sign in and verify your
                    registered email address.
                </p>

                <Link
                    to="/login"
                    className="ecc-registration-submit"
                >
                    Continue to sign in
                </Link>
            </section>
        );
    }

    if (!canRegister) {
        return (
            <section className="ecc-registration">
                <p role="status">
                    Confirm your current session
                    before creating an account.
                </p>

                <Link to="/login">
                    Return to sign in
                </Link>
            </section>
        );
    }

    if (!policy) {
        return (
            <p role="status">
                Checking registration availability…
            </p>
        );
    }

    if (!policy.enabled) {
        return (
            <section className="ecc-registration">
                <p role="status">
                    Customer registration is
                    currently unavailable.
                </p>

                <button
                    type="button"
                    onClick={() =>
                        setRevision(
                            value => value + 1,
                        )
                    }
                >
                    Check again
                </button>

                <Link to="/login">
                    Return to sign in
                </Link>
            </section>
        );
    }

    return (
        <section
            className="ecc-registration"
            aria-busy={busy}
        >
            {message && (
                <p
                    role="status"
                    className="ecc-registration-message"
                >
                    {message}
                </p>
            )}

            <form onSubmit={handleSubmit}>
                <fieldset disabled={busy}>
                    <label className="ecc-registration-field">
                        <span>Account type</span>

                        <select
                            value={clientType}
                            onChange={event =>
                                setClientType(
                                    event.target.value,
                                )
                            }
                        >
                            <option value="individual">
                                Individual
                            </option>

                            <option value="company">
                                Company
                            </option>
                        </select>
                    </label>

                    {clientType === 'company' && (
                        <Input
                            name="companyName"
                            label="Company name"
                            autoComplete="organization"
                            maxLength={200}
                        />
                    )}

                    <div className="ecc-registration-grid">
                        <Input
                            name="firstName"
                            label="First name"
                            autoComplete="given-name"
                            maxLength={100}
                        />

                        <Input
                            name="lastName"
                            label="Last name"
                            autoComplete="family-name"
                            maxLength={100}
                        />
                    </div>

                    <Input
                        name="email"
                        label="Email address"
                        type="email"
                        autoComplete="email"
                        maxLength={254}
                    />

                    <Input
                        name="phone"
                        label="Phone number (optional, international format)"
                        type="tel"
                        autoComplete="tel"
                        required={false}
                        maxLength={16}
                        pattern="[+][1-9][0-9]{7,14}"
                    />

                    <Input
                        name="password"
                        label="Password"
                        type="password"
                        autoComplete="new-password"
                        minLength={
                            policy.minimumPasswordLength
                        }
                        maxLength={
                            policy.maximumPasswordLength
                        }
                    />

                    <Input
                        name="confirmPassword"
                        label="Confirm password"
                        type="password"
                        autoComplete="new-password"
                        maxLength={
                            policy.maximumPasswordLength
                        }
                    />

                    <p className="ecc-registration-help">
                        Use at least {
                            policy.minimumPasswordLength
                        } characters. Choose a unique
                        password you do not use elsewhere.
                    </p>

                    <div
                        className="ecc-registration-consents"
                        key={
                            policy.termsVersion + ':' +
                            policy.privacyVersion
                        }
                    >
                        <label>
                            <input
                                name="termsAccepted"
                                type="checkbox"
                                required
                            />

                            <span>
                                I accept the{' '}

                                <Link
                                    to={policy.termsPath}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    Terms and Conditions
                                </Link>

                                {' '}
                                ({policy.termsVersion}).
                            </span>
                        </label>

                        <label>
                            <input
                                name="privacyAccepted"
                                type="checkbox"
                                required
                            />

                            <span>
                                I have read and accept the{' '}

                                <Link
                                    to={policy.privacyPath}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    Privacy Policy
                                </Link>

                                {' '}
                                ({policy.privacyVersion}).
                            </span>
                        </label>
                    </div>

                    <button
                        type="submit"
                        className="ecc-registration-submit"
                    >
                        {busy
                            ? 'Submitting…'
                            : 'Create customer account'}
                    </button>
                </fieldset>
            </form>

            <p className="ecc-registration-help">
                Email verification is required
                before accessing private account
                information. Registration does not
                subscribe you to marketing messages.
            </p>
        </section>
    );
}