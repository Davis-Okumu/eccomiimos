import { useMemo, useState } from 'react';

import { AuthContext } from './AuthContext.js';
import { appConfig } from '../config/app.config.js';
import { queryClient } from '../api/query.client.js';
import { clearCsrfToken } from '../api/api.client.js';

export default function AuthProvider({ children }) {
    const [previewActive, setPreviewActive] = useState(false);

    const value = useMemo(() => ({
        administrator: null,

        isAuthenticated: false,

        previewActive:
            appConfig.previewEnabled && previewActive,

        canEnterPreview: appConfig.previewEnabled,

        enterPreview() {
            if (appConfig.previewEnabled) {
                setPreviewActive(true);
            }
        },

        signOut() {
            setPreviewActive(false);
            clearCsrfToken();
            queryClient.clear();
        },
    }), [previewActive]);

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}
