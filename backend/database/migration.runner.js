import {
    performance,
} from 'node:perf_hooks';

import {
    discoverMigrations,
} from './migration.discovery.js';

import {
    validateMigration,
    validateMigrationHistory,
} from './migration.validation.js';

import {
    ensureMigrationTable,
    listMigrationHistory,
    recordMigrationStarted,
    recordMigrationProgress,
    recordMigrationApplied,
    recordMigrationFailed,
} from './migration.repository.js';

import {
    assertMigrationLock,
    withMigrationLock,
} from './migration.lock.js';

export async function prepareMigrations(settings) {
    const discovered = await discoverMigrations(
        settings,
    );

    return discovered.map(validateMigration);
}

export function identifyPendingMigrations(
    migrations,
    history,
) {
    validateMigrationHistory(
        migrations,
        history,
    );

    const applied = new Set(
        history.map(
            (record) => Number(record.version),
        ),
    );

    return migrations.filter(
        (migration) => !applied.has(
            migration.version,
        ),
    );
}

export async function applySingleMigration(
    connection,
    settings,
    migration,
) {
    await assertMigrationLock(
        connection,
        settings,
    );

    const startedAt = performance.now();

    await recordMigrationStarted(
        connection,
        migration,
    );

    let completedStatements = 0;

    try {
        for (const statement of migration.statements) {
            await assertMigrationLock(
                connection,
                settings,
            );

            await connection.query(statement);

            completedStatements++;

            await recordMigrationProgress(
                connection,
                migration.version,
                completedStatements,
            );
        }

        const durationMs = Math.round(
            performance.now() - startedAt,
        );

        await recordMigrationApplied(
            connection,
            migration.version,
            durationMs,
        );

        return {
            version: migration.version,
            filename: migration.filename,
            completedStatements,
            durationMs,
        };
    } catch (error) {
        try {
            await assertMigrationLock(
                connection,
                settings,
            );

            await recordMigrationFailed(
                connection,
                migration.version,
                Math.round(
                    performance.now() - startedAt,
                ),
                error,
            );
        } catch {
            // An applying record also blocks future execution.
        }

        throw new Error(
            `Migration ${migration.version} failed. ` +
            'Manual recovery is required before retrying.',
            {
                cause: error,
            },
        );
    }
}

export async function runPendingMigrations(
    connection,
    settings,
    migrations,
) {
    return withMigrationLock(
        connection,
        settings,
        async () => {
            await ensureMigrationTable(connection);

            const history = await listMigrationHistory(
                connection,
            );

            const pending = identifyPendingMigrations(
                migrations,
                history,
            );

            const results = [];

            for (const migration of pending) {
                const result = await applySingleMigration(
                    connection,
                    settings,
                    migration,
                );

                results.push(result);
            }

            return {
                discovered: migrations.length,
                previouslyApplied: history.length,
                newlyApplied: results.length,
                results,
            };
        },
    );
}

export async function getMigrationStatus(
    connection,
    settings,
    migrations,
) {
    return withMigrationLock(
        connection,
        settings,
        async () => {
            const history = await listMigrationHistory(
                connection,
            );

            const records = new Map(
                history.map(
                    (record) => [
                        Number(record.version),
                        record,
                    ],
                ),
            );

            const available = new Set(
                migrations.map(
                    (migration) => migration.version,
                ),
            );

            const results = migrations.map(
                (migration) => {
                    const record = records.get(
                        migration.version,
                    );

                    return {
                        version: migration.version,
                        filename: migration.filename,
                        status: record?.status ?? 'pending',

                        checksumValid: record
                            ? (
                                record.checksum ===
                                    migration.checksum &&
                                record.filename ===
                                    migration.filename
                            )
                            : null,

                        completedStatements:
                            record?.completed_statements ?? 0,

                        statementCount:
                            migration.statements.length,
                    };
                },
            );

            for (const record of history) {
                if (
                    !available.has(
                        Number(record.version),
                    )
                ) {
                    results.push({
                        version: Number(record.version),
                        filename: record.filename,
                        status: 'missing',
                        checksumValid: false,
                    });
                }
            }

            let historyValid = true;

            try {
                validateMigrationHistory(
                    migrations,
                    history,
                );
            } catch {
                historyValid = false;
            }

            return {
                historyValid,
                migrations: results.sort(
                    (first, second) =>
                        first.version - second.version,
                ),
            };
        },
    );
}
