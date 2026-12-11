import { Link } from 'react-router-dom';
import { LockKeyhole, ArrowLeft } from 'lucide-react';

import { accountPreviewEnabled } from '../../features/auth/auth-preview.js';

import './AccountAccessGate.css';

export default function AccountAccessGate({ children }) {
    if (accountPreviewEnabled) {
        return children;
    }

    return (
        <section className="account-access-gate">
            <div className="account-access-gate__content">
                <div className="account-access-gate__icon">
                    <LockKeyhole size={34} />
                </div>

                <span className="eyebrow">
                    Customer account
                </span>

                <h1>Account access unavailable.</h1>

                <p>
                    The customer portal is not currently connected
                    to the authentication service. Private account
                    information cannot be accessed.
                </p>

                <Link to="/">
                    <ArrowLeft size={17} />
                    Return to website
                </Link>
            </div>
        </section>
    );
}
