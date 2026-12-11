import {
    createPaymentLifecycle,
} from './modules/payments/online-payment.lifecycle.js';
import { createServer } from 'node:http';

import { config } from './config/env.js';
import { logger } from './config/logger.config.js';

import { createBackgroundJobLifecycle } from './jobs/job.lifecycle.js';
import { createOutboxLifecycle } from './outbox/outbox.lifecycle.js';

import {
    configureHttpServer,
    getListenOptions,
} from './config/server.config.js';

import {
    markApplicationReady,
    markApplicationStopping,
    markApplicationStopped,
} from './config/lifecycle.config.js';

import {
    initializeDatabasePool,
    closeDatabasePool,
} from './database/index.js';

import {
    createApp,
} from './app.js';

let server = null;
let backgroundJobs = null;
let paymentLifecycle = null;
let outboxLifecycle = null;
let shutdownPromise = null;
let startupPromise = null;
let requestedExitCode = 0;
let stopping = false;

const sockets = new Set();

function listen(httpServer) {
    return new Promise((resolve, reject) => {
        const onError = (error) => {
            httpServer.removeListener('listening', onListening);
            reject(error);
        };

        const onListening = () => {
            httpServer.removeListener('error', onError);
            resolve();
        };

        httpServer.once('error', onError);
        httpServer.once('listening', onListening);

        httpServer.listen(getListenOptions());
    });
}

async function closeHttpServer() {
    if (!server?.listening) {
        return;
    }

    await new Promise((resolve, reject) => {
        server.close((error) => {
            if (error) {
                reject(error);
            } else {
                resolve();
            }
        });

        server.closeIdleConnections?.();
    });
}

export function shutdown(
    reason = 'shutdown',
    exitCode = 0,
) {
    requestedExitCode = Math.max(
        requestedExitCode,
        exitCode,
    );

    if (shutdownPromise) {
        if (requestedExitCode !== 0) {
            process.exitCode = requestedExitCode;
        }

        return shutdownPromise;
    }

    stopping = true;
    markApplicationStopping();

    shutdownPromise = (async () => {
        logger.info({
            event: 'server_shutdown_started',
            reason,
        });

        const timeout = setTimeout(() => {
            logger.error({
                event: 'server_shutdown_timeout',
            });

            for (const socket of sockets) {
                socket.destroy();
            }

            process.exit(1);
        }, config.app.shutdownTimeoutMs);

        try {
            // Wait for startup to settle before closing resources.
            // The process-wide hard deadline remains active.
            if (startupPromise) {
                await startupPromise.catch(() => {});
            }

            const results = await Promise.allSettled([
                (async () => {
                    if (!paymentLifecycle) {
                        return;
                    }

                    const result =
                        await paymentLifecycle.stop();

                    if (!result.drained) {
                        throw new Error(
                            'Payment worker did not drain.',
                        );
                    }
                })(),
                (async () => {
                    if (!outboxLifecycle) {
                        return;
                    }

                    const result =
                        await outboxLifecycle.stop();

                    if (
                        !result.drained ||
                        result.timedOut
                    ) {
                        throw new Error(
                            'Outbox shutdown did not complete.',
                        );
                    }
                })(),
                Promise.resolve().then(() => closeHttpServer()),

                Promise.resolve().then(async () => {
                    if (!backgroundJobs) {
                        return;
                    }

                    const result = await backgroundJobs.stop();

                    if (!result.drained || result.timedOut) {
                        throw new Error(
                            'Background job shutdown did not complete.',
                        );
                    }
                }),
            ]);

            if (
                results.some(
                    (result) => result.status === 'rejected',
                )
            ) {
                throw new Error(
                    'Application resources did not drain cleanly.',
                );
            }

            await closeDatabasePool();

            markApplicationStopped();

            logger.info({
                event: 'server_shutdown_completed',
            });

            process.exitCode = requestedExitCode;

            clearTimeout(timeout);
        } catch (error) {
            process.exitCode = 1;

            logger.error({
                event: 'server_shutdown_failed',
                err: error,
            });

            // Keep the hard deadline armed when cleanup fails.
            // Do not report a clean shutdown.
        }
    })();

    return shutdownPromise;
}

async function startServer() {
    logger.info({
        event: 'server_startup_started',
    });

    await initializeDatabasePool();

    if (stopping) {
        return;
    }

    const app = createApp();

    server = configureHttpServer(
        createServer(app),
    );

    server.on('connection', (socket) => {
        sockets.add(socket);

        socket.once('close', () => {
            sockets.delete(socket);
        });
    });

    await listen(server);

    if (stopping) {
        return;
    }

    server.on('error', (error) => {
        logger.error({
            event: 'http_server_failed',
            err: error,
        });

        void shutdown('http_server_error', 1);
    });

    backgroundJobs = createBackgroundJobLifecycle({
        onEvent(event) {
            logger.info({
                event: event.type,
                ...event,
            });
        },
    });

    backgroundJobs.start();

    outboxLifecycle = createOutboxLifecycle();

    outboxLifecycle.start();

    paymentLifecycle = createPaymentLifecycle({
        onEvent(event) {
            logger.info({
                event: event.type,
            });
        },
    });

    paymentLifecycle.start();

    markApplicationReady();

    logger.info({
        event: 'server_startup_completed',
        host: config.app.host,
        port: config.app.port,
        environment: config.app.environment,
    });
}

process.once('SIGINT', () => {
    void shutdown('SIGINT');
});

process.once('SIGTERM', () => {
    void shutdown('SIGTERM');
});

process.on('uncaughtException', (error) => {
    logger.fatal({
        event: 'uncaught_exception',
        err: error,
    });

    void shutdown('uncaught_exception', 1);
});

process.on('unhandledRejection', (error) => {
    logger.fatal({
        event: 'unhandled_rejection',
        err: error,
    });

    void shutdown('unhandled_rejection', 1);
});

startupPromise = startServer();

startupPromise.catch((error) => {
    logger.fatal({
        event: 'server_startup_failed',
        err: error,
    });

    void shutdown('startup_failure', 1);
});
