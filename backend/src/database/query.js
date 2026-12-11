import {
    getDatabasePool,
} from './pool.js';

import {
    mapDatabaseError,
} from '../errors/error.mapper.js';

import {
    createComponentLogger,
    logErrorEvent,
} from '../utils/logger.utils.js';

const logger = createComponentLogger('database.query');

export function validateDatabaseStatement(
    sql,
    parameters = [],
) {
    if (
        typeof sql !== 'string' ||
        sql.trim().length === 0
    ) {
        throw new TypeError(
            'A database statement is required.',
        );
    }

    if (!Array.isArray(parameters)) {
        throw new TypeError(
            'Database parameters must be an array.',
        );
    }

    for (const parameter of parameters) {
        if (parameter === undefined) {
            throw new TypeError(
                'Undefined database parameters are not permitted.',
            );
        }

        if (
            typeof parameter === 'number' &&
            !Number.isFinite(parameter)
        ) {
            throw new TypeError(
                'Database numeric parameters must be finite.',
            );
        }
    }
}

function validateExecutor(executor) {
    if (
        !executor ||
        typeof executor.execute !== 'function'
    ) {
        throw new TypeError(
            'A valid database executor is required.',
        );
    }
}

function logQueryFailure(error) {
    try {
        logErrorEvent(
            logger,
            'database_statement_failed',
            error,
        );
    } catch {
        // Do not log SQL text or parameter values.
    }
}

export async function executeDatabaseStatement(
    sql,
    parameters = [],
    executor = undefined,
) {
    validateDatabaseStatement(sql, parameters);

    const activeExecutor =
        executor ?? getDatabasePool();

    validateExecutor(activeExecutor);

    try {
        const [result] = await activeExecutor.execute(
            sql,
            parameters,
        );

        return result;
    } catch (error) {
        logQueryFailure(error);

        throw mapDatabaseError(error);
    }
}

export async function queryRows(
    sql,
    parameters = [],
    executor = undefined,
) {
    const result = await executeDatabaseStatement(
        sql,
        parameters,
        executor,
    );

    if (!Array.isArray(result)) {
        throw new TypeError(
            'Expected a database row result.',
        );
    }

    return result;
}

export async function queryOne(
    sql,
    parameters = [],
    executor = undefined,
) {
    const rows = await queryRows(
        sql,
        parameters,
        executor,
    );

    if (rows.length > 1) {
        throw new Error(
            'Expected at most one database row.',
        );
    }

    return rows[0] ?? null;
}

export async function executeMutation(
    sql,
    parameters = [],
    executor = undefined,
) {
    const result = await executeDatabaseStatement(
        sql,
        parameters,
        executor,
    );

    if (
        !result ||
        Array.isArray(result) ||
        !Number.isSafeInteger(result.affectedRows)
    ) {
        throw new TypeError(
            'Expected a database mutation result.',
        );
    }

    return {
        affectedRows: result.affectedRows,
        insertId: result.insertId ?? null,
        warningStatus: result.warningStatus ?? 0,
    };
}
