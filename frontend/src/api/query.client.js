import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 60_000,

            gcTime: 300_000,

            refetchOnWindowFocus: false,

            retry(failureCount, error) {
                const status = error?.response?.status;

                if (
                    status >= 400 &&
                    status < 500
                ) {
                    return false;
                }

                return failureCount < 1;
            },
        },

        mutations: {
            retry: false,
        },
    },
});
