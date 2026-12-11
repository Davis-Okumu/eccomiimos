export async function seedTableExists(connection) {
    const [rows] = await connection.execute(`
        SELECT COUNT(*) AS total
        FROM information_schema.tables
        WHERE table_schema = DATABASE()
          AND table_name = ?
    `, ['schema_seeds']);

    return Number(rows[0].total) === 1;
}

export async function ensureSeedTable(connection) {
    await connection.query(`
        CREATE TABLE IF NOT EXISTS schema_seeds (
            version INT UNSIGNED NOT NULL,
            filename VARCHAR(180) NOT NULL,
            checksum CHAR(64)
                CHARACTER SET ascii
                COLLATE ascii_bin NOT NULL,
            duration_ms BIGINT UNSIGNED NOT NULL,
            applied_at DATETIME(6) NOT NULL
                DEFAULT CURRENT_TIMESTAMP(6),

            PRIMARY KEY (version),
            UNIQUE KEY uq_schema_seeds_filename (filename)
        ) ENGINE=InnoDB
          DEFAULT CHARSET=utf8mb4
          COLLATE=utf8mb4_0900_ai_ci
    `);
}

export async function listSeedHistory(connection) {
    if (!(await seedTableExists(connection))) {
        return [];
    }

    const [rows] = await connection.execute(`
        SELECT version, filename, checksum,
               duration_ms, applied_at
        FROM schema_seeds
        ORDER BY version ASC
    `);

    return rows;
}

export async function recordAppliedSeed(
    connection,
    seed,
    durationMs,
) {
    await connection.execute(`
        INSERT INTO schema_seeds (
            version,
            filename,
            checksum,
            duration_ms
        )
        VALUES (?, ?, ?, ?)
    `, [
        seed.version,
        seed.filename,
        seed.checksum,
        durationMs,
    ]);
}

export function validateSeedHistory(seeds, history) {
    const available = new Map(
        seeds.map(seed => [seed.version, seed]),
    );

    const applied = new Set();
    let highest = 0;

    for (const row of history) {
        const version = Number(row.version);
        const seed = available.get(version);

        if (
            !seed ||
            applied.has(version) ||
            seed.filename !== row.filename ||
            seed.checksum !== row.checksum
        ) {
            throw new Error('Seed history integrity violation.');
        }

        applied.add(version);
        highest = Math.max(highest, version);
    }

    for (const seed of seeds) {
        if (
            seed.version < highest &&
            !applied.has(seed.version)
        ) {
            throw new Error('Out-of-order seed detected.');
        }
    }

    return applied;
}
