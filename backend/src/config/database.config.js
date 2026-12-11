import {
    readFileSync,
} from 'node:fs';

import {
    resolve,
} from 'node:path';

import {
    backendRoot,
    config,
} from './env.js';

export function createDatabaseSslOptions() {
    if (!config.database.sslEnabled) {
        return undefined;
    }

    const options = {
        rejectUnauthorized: true,
        minVersion: 'TLSv1.2',
    };

    if (config.database.sslCaPath) {
        const caPath = resolve(
            backendRoot,
            config.database.sslCaPath,
        );

        options.ca = readFileSync(
            caPath,
            'utf8',
        );
    }

    return options;
}

export function createDatabasePoolOptions() {
    const database = config.database;

    return {
        host: database.host,
        port: database.port,
        user: database.user,
        password: database.password,
        database: database.database,

        waitForConnections: true,
        connectionLimit: database.connectionLimit,
        maxIdle: database.connectionLimit,
        queueLimit: database.queueLimit,
        connectTimeout: database.connectTimeout,
        idleTimeout: database.idleTimeout,

        enableKeepAlive: true,
        keepAliveInitialDelay: 0,

        charset: database.charset,
        timezone: database.timezone,

        ssl: createDatabaseSslOptions(),

        multipleStatements: false,
        namedPlaceholders: false,

        supportBigNumbers: true,
        bigNumberStrings: true,
        decimalNumbers: false,
        dateStrings: true,

        rowsAsArray: false,
        debug: false,
        trace: false,
    };
}

export function getDatabaseConfigurationSummary() {
    return Object.freeze({
        connectionLimit: config.database.connectionLimit,
        queueLimit: config.database.queueLimit,
        connectTimeout: config.database.connectTimeout,
        idleTimeout: config.database.idleTimeout,
        sslEnabled: config.database.sslEnabled,
        charset: config.database.charset,
        timezone: config.database.timezone,
        multipleStatements: false,
    });
}
