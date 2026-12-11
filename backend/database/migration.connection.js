import mysql from 'mysql2/promise';

import {
    validateDatabaseIdentifier,
} from './migration.config.js';

export async function openMigrationConnection(
    settings,
    {
        selectDatabase = true,
    } = {},
) {
    const connection = await mysql.createConnection({
        host: settings.host,
        port: settings.port,
        user: settings.user,
        password: settings.password,

        database: selectDatabase
            ? settings.database
            : undefined,

        connectTimeout: settings.connectTimeout,
        charset: settings.charset,
        timezone: settings.timezone,
        ssl: settings.ssl,

        multipleStatements: false,
        namedPlaceholders: false,
        supportBigNumbers: true,
        bigNumberStrings: true,
        decimalNumbers: false,
        dateStrings: true,

        enableKeepAlive: true,
        debug: false,
        trace: false,
    });

    try {
        await connection.query(
            "SET SESSION time_zone = '+00:00'",
        );

        await connection.query(
            'SET SESSION autocommit = 1',
        );

        await connection.query(
            'SET SESSION foreign_key_checks = 1',
        );

        await connection.query(
            'SET SESSION unique_checks = 1',
        );

        return connection;
    } catch (error) {
        connection.destroy();
        throw error;
    }
}

export async function provisionMigrationDatabase(
    connection,
    databaseName,
) {
    const database = validateDatabaseIdentifier(
        databaseName,
    );

    await connection.query(
        `CREATE DATABASE IF NOT EXISTS \`${database}\`
         CHARACTER SET utf8mb4
         COLLATE utf8mb4_0900_ai_ci`,
    );
}

export async function closeMigrationConnection(
    connection,
) {
    if (!connection) {
        return;
    }

    try {
        await connection.end();
    } catch (error) {
        connection.destroy();
        throw error;
    }
}
