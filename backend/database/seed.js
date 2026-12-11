import {
    getSeedConfig,
} from './seed.config.js';

import {
    openMigrationConnection,
    closeMigrationConnection,
} from './migration.connection.js';

import {
    runPendingSeeds,
    getSeedStatus,
} from './seed.runner.js';

async function main() {
    const args = process.argv.slice(2);

    if (args.includes('--help')) {
        console.log(
            'Usage: node database/seed.js [up|status]',
        );
        return;
    }

    const command = args[0] ?? 'up';

    if (
        args.length > 1 ||
        !['up', 'status'].includes(command)
    ) {
        throw new Error('Invalid seed command.');
    }

    const settings = getSeedConfig();

    const connection = await openMigrationConnection(
        settings,
    );

    try {
        if (command === 'status') {
            console.table(
                await getSeedStatus(connection, settings),
            );
            return;
        }

        const result = await runPendingSeeds(
            connection,
            settings,
        );

        console.log('Seed execution completed.');
        console.log(`Discovered: ${result.discovered}`);
        console.log(
            `Previously applied: ${result.previouslyApplied}`,
        );
        console.log(
            `Newly applied: ${result.newlyApplied}`,
        );

        console.table(result.results);
    }
    finally {
        await closeMigrationConnection(connection);
    }
}

main().catch(error => {
    const code = error?.cause?.code ?? error?.code;

    const safeCode =
        typeof code === 'string' &&
        /^[A-Z0-9_]{1,100}$/.test(code)
            ? code
            : 'SEED_EXECUTION_FAILED';

    console.error(`Seed operation failed: ${safeCode}`);

    process.exitCode = 1;
});
