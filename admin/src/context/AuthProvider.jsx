import { useState } from 'react';

import { AuthContext } from './AuthContext.js';
import { appConfig } from '../config/app.config.js';
import { queryClient } from '../api/query.client.js';
import { clearCsrfToken } from '../api/api.client.js';

import {
    useAuthenticationSession,
} from '../features/auth/useAuthenticationSession.js';

export default function AuthProvider({ children }) {
    const auth = useAuthenticationSession();

    const [previewActive, setPreviewActive] =
        useState(false);

    const canEnterPreview =
        !auth.authenticationEnabled &&
        appConfig.isDevelopment &&
        appConfig.previewEnabled;

    const value = {
        ...auth,

        administrator:
            auth.session.isAuthenticated
                ? {
                    publicId:
                        auth.session.actor.actorPublicId,
                }
                : null,

        isAuthenticated:
            auth.session.isAuthenticated,

        previewActive:
            canEnterPreview && previewActive,

        canEnterPreview,

        enterPreview() {
            if (canEnterPreview) {
                setPreviewActive(true);
            }
        },

        async signOut() {
            setPreviewActive(false);

            if (auth.authenticationEnabled) {
                return auth.signOut();
            }

            clearCsrfToken();
            await queryClient.cancelQueries();
            queryClient.clear();

            return auth.session;
        },
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}