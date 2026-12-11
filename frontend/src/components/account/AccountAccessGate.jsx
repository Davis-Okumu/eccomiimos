import {
    Link,
    Navigate,
} from 'react-router-dom';

import {
    LockKeyhole,
    ArrowLeft,
} from 'lucide-react';

import {
    useCustomerAuth,
} from '../../hooks/useCustomerAuth.js';

import {
    resolveApplicationAccess,
} from '../../features/auth/application-access.policy.mjs';

import VerifiedWorkspace
    from '../../features/resources/VerifiedResourceWorkspace.jsx';

import './AccountAccessGate.css';

export default function AccountAccessGate({
    children,
}) {
    const auth = useCustomerAuth();

    const access = resolveApplicationAccess({
        actorType: 'client',

        authenticationEnabled:
            auth.authenticationEnabled,

        previewEnabled:
            auth.previewActive,

        session:
            auth.session,
    });

    if (access === 'preview') {
        return children;
    }

    if (access === 'verified') {
        /*
         * Do not mount preview-only resource pages
         * in an authenticated customer session.
         */

        return (
            <VerifiedWorkspace
                auth={auth}
                actorType="client"
            />
        );
    }

    if (access === 'loading') {
        return (
            <div
                role="status"
                className="ecc-session-loading"
            >
                Checking your session...
            </div>
        );
    }

    if (
        access === 'authentication_required'
    ) {
        return (
            <Navigate
                to="/login"
                replace
            />
        );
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

                <h1>
                    Account access unavailable.
                </h1>

                <p>
                    The customer portal is not
                    currently connected to the
                    authentication service.
                </p>

                <Link to="/">
                    <ArrowLeft size={17} />
                    Return to website
                </Link>
            </div>
        </section>
    );
}