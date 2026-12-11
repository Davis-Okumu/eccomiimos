import {
    Navigate,
    Outlet,
} from 'react-router-dom';

import {
    useAuth,
} from '../../hooks/useAuth.js';

import {
    resolveApplicationAccess,
} from './application-access.policy.mjs';

import VerifiedWorkspace
    from '../resources/VerifiedResourceWorkspace.jsx';

export default function AdminAccessGate() {
    const auth = useAuth();

    const access = resolveApplicationAccess({
        actorType: 'admin',

        authenticationEnabled:
            auth.authenticationEnabled,

        previewEnabled:
            auth.previewActive,

        session:
            auth.session,
    });

    if (access === 'preview') {
        return <Outlet />;
    }

    if (access === 'verified') {
        /*
         * Existing administration providers and
         * sample records remain preview-only.
         */

        return (
            <VerifiedWorkspace
                auth={auth}
                actorType="admin"
            />
        );
    }

    if (access === 'loading') {
        return (
            <div
                role="status"
                className="ecc-session-loading"
            >
                Checking administrator session...
            </div>
        );
    }

    return (
        <Navigate
            to="/login"
            replace
        />
    );
}