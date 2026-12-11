import { ShieldCheck, UserRound } from 'lucide-react';

import AccountSection from '../../components/account/AccountSection.jsx';
import { usePageTitle } from '../../hooks/usePageTitle.js';

import './AccountProfilePage.css';

const fields = [
    ['firstName', 'First name', 'text'],
    ['lastName', 'Last name', 'text'],
    ['email', 'Email address', 'email'],
    ['phone', 'Phone number', 'tel'],
];

export default function AccountProfilePage() {
    usePageTitle('My profile');

    return (
        <>
            <AccountSection
                title="Personal information"
                description="Manage your contact and account details."
            >
                <div className="account-profile__identity">
                    <div className="account-profile__avatar">
                        <UserRound size={34} />
                    </div>

                    <div>
                        <h3>Customer profile</h3>
                        <p>Not authenticated</p>
                    </div>
                </div>

                <form
                    className="account-profile__form"
                    onSubmit={event => event.preventDefault()}
                >
                    <fieldset disabled>
                        {fields.map(([name, label, type]) => (
                            <div key={name}>
                                <label htmlFor={`profile-${name}`}>
                                    {label}
                                </label>

                                <input
                                    id={`profile-${name}`}
                                    name={name}
                                    type={type}
                                    placeholder="Unavailable"
                                />
                            </div>
                        ))}

                        <button
                            type="submit"
                            className="button button--primary"
                        >
                            Save changes
                        </button>
                    </fieldset>
                </form>
            </AccountSection>

            <AccountSection
                title="Account security"
                description="Manage your password and security preferences."
            >
                <div className="account-profile__security">
                    <ShieldCheck size={28} />

                    <div>
                        <strong>Security settings unavailable</strong>

                        <p>
                            Password changes and session management
                            require an authenticated account.
                        </p>
                    </div>
                </div>
            </AccountSection>
        </>
    );
}
