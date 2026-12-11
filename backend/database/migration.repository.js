export async function migrationTableExists(connection) {
    const [rows] = await connection.execute(
        `
            SELECT COUNT(*) AS table_count
            FROM information_schema.tables
            WHERE table_schema = DATABASE()
              AND table_name = ?
        `,
        ['schema_migrations'],
    );

    return Number(rows[0].table_count) === 1;
}

export async function ensureMigrationTable(connection) {
    await connection.query(
        `
            CREATE TABLE IF NOT EXISTS schema_migrations (
                version INT UNSIGNED NOT NULL,
                filename VARCHAR(180) NOT NULL,
                checksum CHAR(64)
                    CHARACTER SET ascii
                    COLLATE ascii_bin NOT NULL,

                status ENUM(
                    'applying',
                    'applied',
                    'failed'
                ) NOT NULL,

                statement_count INT UNSIGNED NOT NULL,
                completed_statements INT UNSIGNED
                    NOT NULL DEFAULT 0,

                started_at DATETIME(6) NOT NULL
                    DEFAULT CURRENT_TIMESTAMP(6),

                applied_at DATETIME(6) NULL,
                failed_at DATETIME(6) NULL,
                duration_ms BIGINT UNSIGNED NULL,
                failure_code VARCHAR(100) NULL,

                PRIMARY KEY (version),
                UNIQUE KEY uq_schema_migration_filename (
                    filename
                ),

                KEY idx_schema_migration_status (
                    status
                )
            )
            ENGINE = InnoDB
            DEFAULT CHARSET = utf8mb4
            COLLATE = utf8mb4_0900_ai_ci
        `,
    );
}

export async function listMigrationHistory(connection) {
    if (!(await migrationTableExists(connection))) {
        return [];
    }

    const [rows] = await connection.query(
        `
            SELECT
                version,
                filename,
                checksum,
                status,
                statement_count,
                completed_statements,
                started_at,
                applied_at,
                failed_at,
                duration_ms,
                failure_code
            FROM schema_migrations
            ORDER BY version ASC
        `,
    );

    return rows;
}

export async function recordMigrationStarted(
    connection,
    migration,
) {
    await connection.execute(
        `
            INSERT INTO schema_migrations (
                version,
                filename,
                checksum,
                status,
                statement_count,
                completed_statements
            )
            VALUES (?, ?, ?, 'applying', ?, 0)
        `,
        [
            migration.version,
            migration.filename,
            migration.checksum,
            migration.statements.length,
        ],
    );
}

function assertSingleRecord(result) {
    if (result.affectedRows !== 1) {
        throw new Error(
            'Unexpected migration history state.',
        );
    }
}

export async function recordMigrationProgress(
    connection,
    version,
    completedStatements,
) {
    const [result] = await connection.execute(
        `
            UPDATE schema_migrations
            SET completed_statements = ?
            WHERE version = ?
              AND status = 'applying'
        `,
        [
            completedStatements,
            version,
        ],
    );

    assertSingleRecord(result);
}

export async function recordMigrationApplied(
    connection,
    version,
    durationMs,
) {
    const [result] = await connection.execute(
        `
            UPDATE schema_migrations
            SET status = 'applied',
                applied_at = UTC_TIMESTAMP(6),
                duration_ms = ?
            WHERE version = ?
              AND status = 'applying'
              AND completed_statements = statement_count
        `,
        [
            durationMs,
            version,
        ],
    );

    assertSingleRecord(result);
}

export async function recordMigrationFailed(
    connection,
    version,
    durationMs,
    error,
) {
    const failureCode =
        typeof error?.code === 'string' &&
        /^[A-Z0-9_]{1,100}$/.test(error.code)
            ? error.code
            : 'MIGRATION_FAILED';

    const [result] = await connection.execute(
        `
            UPDATE schema_migrations
            SET status = 'failed',
                failed_at = UTC_TIMESTAMP(6),
                duration_ms = ?,
                failure_code = ?
            WHERE version = ?
              AND status = 'applying'
        `,
        [
            durationMs,
            failureCode,
            version,
        ],
    );

    assertSingleRecord(result);
}
