import {
    useEffect,
    useSyncExternalStore,
} from 'react';

import {
    authenticationController,
    initializeAuthentication,
    isAuthenticationEnabled,
} from './auth.runtime.js';

import {
    queryClient,
} from '../../api/query.client.js';

export function useAuthenticationSession() {
    const session = useSyncExternalStore(
        authenticationController.subscribe,
        authenticationController.getSnapshot,
        authenticationController.getSnapshot,
    );

    useEffect(() => {
        if (isAuthenticationEnabled()) {
            initializeAuthentication().catch(() => {
                // Controller state represents failures.
            });
        }
    }, []);

    return {
        session,

        authenticationEnabled:
            isAuthenticationEnabled(),

        async signIn(credentials) {
            if (!isAuthenticationEnabled()) {
                return authenticationController.getSnapshot();
            }

            await queryClient.cancelQueries();
            queryClient.clear();

            return authenticationController.signIn(
                credentials,
            );
        },

        async restoreSession() {
            return authenticationController.restore();
        },

        async signOut() {
            try {
                return await authenticationController.signOut();
            } finally {
                await queryClient.cancelQueries();
                queryClient.clear();
            }
        },
    };
}