import {
    CustomerAuthContext,
} from './CustomerAuthContext.js';

import {
    useAuthenticationSession,
} from '../features/auth/useAuthenticationSession.js';

import {
    accountPreviewEnabled,
} from '../features/auth/auth-preview.js';

export default function CustomerAuthProvider({
    children,
}) {
    const auth = useAuthenticationSession();

    const value = {
        ...auth,

        customer: auth.session.isAuthenticated
            ? {
                publicId:
                    auth.session.actor.actorPublicId,
            }
            : null,

        isAuthenticated:
            auth.session.isAuthenticated,

        previewActive:
            !auth.authenticationEnabled &&
            accountPreviewEnabled,
    };

    return (
        <CustomerAuthContext.Provider value={value}>
            {children}
        </CustomerAuthContext.Provider>
    );
}