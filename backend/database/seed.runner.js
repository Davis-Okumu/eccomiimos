import { performance } from 'node:perf_hooks';

import {
    prepareMigrations,
} from './migration.runner.js';

import {
    listMigrationHistory,
} from './migration.repository.js';

import {
    validateMigrationHistory,
} from './migration.validation.js';

import {
    withMigrationLock,
    assertMigrationLock,
} from './migration.lock.js';

import {
    discoverSeeds,
    loadSeed,
} from './seed.discovery.js';

import {
    ensureSeedTable,
    listSeedHistory,
    recordAppliedSeed,
    validateSeedHistory,
} from './seed.repository.js';

async function verifySchema(connection, settings) {
    const migrations = await prepareMigrations(settings);

    const history = await listMigrationHistory(connection);

    validateMigrationHistory(migrations, history);

    if (
        migrations.length === 0 ||
        migrations.length !== history.length
    ) {
        throw new Error(
            'All migrations must be applied before seeding.',
        );
    }
}

export async function getSeedStatus(
    connection,
    settings,
) {
    return withMigrationLock(
        connection,
        settings,
        async () => {
            const seeds = await discoverSeeds(settings);

            const history = await listSeedHistory(connection);

            const applied = validateSeedHistory(
                seeds,
                history,
            );

            return seeds.map(seed => ({
                version: seed.version,
                filename: seed.filename,
                status: applied.has(seed.version)
                    ? 'applied'
                    : 'pending',
            }));
        },
    );
}

export async function runPendingSeeds(
    connection,
    settings,
) {
    // Share the migration lock to prevent simultaneous
    // schema modification and seed execution.
    return withMigrationLock(
        connection,
        settings,
        async () => {
            await verifySchema(connection, settings);

            const seeds = await discoverSeeds(settings);

            await ensureSeedTable(connection);

            const history = await listSeedHistory(connection);

            const applied = validateSeedHistory(
                seeds,
                history,
            );

            const results = [];

            for (const seed of seeds) {
                if (applied.has(seed.version)) {
                    continue;
                }

                await assertMigrationLock(
                    connection,
                    settings,
                );

                const up = await loadSeed(seed);
                const started = performance.now();

                await connection.beginTransaction();

                try {
                    await up(connection);

                    await assertMigrationLock(
                        connection,
                        settings,
                    );

                    await recordAppliedSeed(
                        connection,
                        seed,
                        Math.round(
                            performance.now() - started,
                        ),
                    );

                    await connection.commit();

                    results.push({
                        version: seed.version,
                        filename: seed.filename,
                        status: 'applied',
                    });
                }
                catch (error) {
                    try {
                        await connection.rollback();
                    }
                    catch {
                        connection.destroy();
                    }

                    throw new Error(
                        `Seed ${seed.version} failed.`,
                        { cause: error },
                    );
                }
            }

            return {
                discovered: seeds.length,
                previouslyApplied: applied.size,
                newlyApplied: results.length,
                results,
            };
        },
    );
}
