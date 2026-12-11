import {
    isVerifiedApplicationSession,
    shouldInvalidateSession,
} from './application-access.policy.mjs';

export function installSessionInvalidation({
    client,
    controller,
    queryClient,
    actorType,
    isEnabled,
}) {
    if (
        typeof client?.interceptors?.request?.use !==
            'function' ||
        typeof client?.interceptors?.response?.use !==
            'function'
    ) {
        throw new TypeError(
            'Configured HTTP client required.',
        );
    }

    const requestSnapshots = new WeakMap();

    client.interceptors.request.use(config => {
        const path = config.url;

        const session =
            controller.getSnapshot();

        if (
            isEnabled() === true &&
            typeof path === 'string' &&
            path.startsWith(`/${actorType}/`) &&
            !path.startsWith(`/${actorType}/auth/`) &&
            isVerifiedApplicationSession(
                session,
                actorType,
            )
        ) {
            requestSnapshots.set(
                config,
                session,
            );
        }

        return config;
    });

    client.interceptors.response.use(
        response => response,

        error => {
            const originalConfig = error?.config;

            const originalSession =
                originalConfig &&
                typeof originalConfig === 'object'
                    ? requestSnapshots.get(
                        originalConfig,
                    )
                    : undefined;

            if (
                isEnabled() === true &&
                shouldInvalidateSession({
                    currentSession:
                        controller.getSnapshot(),

                    requestSession:
                        originalSession,

                    status:
                        error?.response?.status,

                    actorType,
                })
            ) {
                /*
                 * Clear the rejected identity immediately.
                 * A stale failure from an older session
                 * cannot invalidate a replacement session.
                 */

                controller.forgetLocalSession();

                Promise.resolve()
                    .then(() =>
                        queryClient.cancelQueries(),
                    )
                    .catch(() => {});

                queryClient.clear();
            }

            return Promise.reject(error);
        },
    );
}