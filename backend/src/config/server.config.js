import { config } from './env.js';

export const SERVER_TIMEOUTS = Object.freeze({
    requestTimeoutMs: 120000,
    headersTimeoutMs: 15000,
    keepAliveTimeoutMs: 5000,
    maxRequestsPerSocket: 1000,
});

export function configureHttpServer(server) {
    server.requestTimeout =
        SERVER_TIMEOUTS.requestTimeoutMs;

    server.headersTimeout =
        SERVER_TIMEOUTS.headersTimeoutMs;

    server.keepAliveTimeout =
        SERVER_TIMEOUTS.keepAliveTimeoutMs;

    server.maxRequestsPerSocket =
        SERVER_TIMEOUTS.maxRequestsPerSocket;

    return server;
}

export function getListenOptions() {
    return {
        host: config.app.host,
        port: config.app.port,
    };
}
