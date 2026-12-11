import {
    getMigrationConfig,
    MIGRATION_COMMANDS,
} from './migration.config.js';

import {
    openMigrationConnection,
    closeMigrationConnection,
    provisionMigrationDatabase,
} from './migration.connection.js';

import {
    prepareMigrations,
    runPendingMigrations,
    getMigrationStatus,
} from './migration.runner.js';

import {
    withMigrationLock,
} from './migration.lock.js';

function printUsage() {
    console.log(
        [
            'ECCOMIIMOS DATABASE MIGRATIONS',
            '',
            'npm run db:migrate',
            'npm run db:status',
            'npm run db:rollback',
            '',
            'node database/migrate.js provision --confirm',
            '',
            'Automatic destructive rollback is disabled.',
        ].join('\n'),
    );
}

function safeErrorCode(error) {
    const code = error?.cause?.code ?? error?.code;

    return (
        typeof code === 'string' &&
        /^[A-Z0-9_]{1,100}$/.test(code)
    )
        ? code
        : 'MIGRATION_OPERATION_FAILED';
}

async function main() {
    const [command, ...flags] = process.argv.slice(2);

    if (
        !command ||
        command === '--help' ||
        command === 'help'
    ) {
        printUsage();
        return;
    }

    if (
        !Object.values(MIGRATION_COMMANDS).includes(
            command,
        )
    ) {
        printUsage();
        process.exitCode = 1;
        return;
    }

    if (command === MIGRATION_COMMANDS.DOWN) {
        console.error(
            'Automatic rollback is disabled. ' +
            'Use an approved recovery or corrective migration.',
        );

        process.exitCode = 1;
        return;
    }

    if (
        command === MIGRATION_COMMANDS.PROVISION
            ? (
                flags.length !== 1 ||
                flags[0] !== '--confirm'
            )
            : flags.length !== 0
    ) {
        console.error(
            'Invalid migration command arguments.',
        );

        process.exitCode = 1;
        return;
    }

    let connection = null;

    try {
        const settings = getMigrationConfig();

        const migrations =
            command === MIGRATION_COMMANDS.PROVISION
                ? []
                : await prepareMigrations(settings);

        connection = await openMigrationConnection(
            settings,
            {
                selectDatabase:
                    command !== MIGRATION_COMMANDS.PROVISION,
            },
        );

        if (command === MIGRATION_COMMANDS.PROVISION) {
            await withMigrationLock(
                connection,
                settings,
                async () => {
                    await provisionMigrationDatabase(
                        connection,
                        settings.database,
                    );
                },
            );

            console.log(
                'Database provisioning completed.',
            );

            return;
        }

        if (command === MIGRATION_COMMANDS.STATUS) {
            const status = await getMigrationStatus(
                connection,
                settings,
                migrations,
            );

            console.table(status.migrations);

            console.log(
                `Migration history valid: ${status.historyValid}`,
            );

            if (!status.historyValid) {
                process.exitCode = 1;
            }

            return;
        }

        const result = await runPendingMigrations(
            connection,
            settings,
            migrations,
        );

        console.log(
            `Discovered migrations: ${result.discovered}`,
        );

        console.log(
            `Previously applied: ${result.previouslyApplied}`,
        );

        console.log(
            `Newly applied: ${result.newlyApplied}`,
        );

        if (result.results.length > 0) {
            console.table(result.results);
        }

        console.log(
            'Migration operation completed.',
        );
    } catch (error) {
        console.error(
            `Migration operation failed: ${safeErrorCode(error)}`,
        );

        console.error(
            'Review configuration and migration status. ' +
            'Do not retry a partially applied migration blindly.',
        );

        process.exitCode = 1;
    } finally {
        if (connection) {
            try {
                await closeMigrationConnection(
                    connection,
                );
            } catch {
                console.error(
                    'Migration connection cleanup failed.',
                );

                process.exitCode = 1;
            }
        }
    }
}

main().catch(() => {
    console.error(
        'Unexpected migration initialization failure.',
    );

    process.exitCode = 1;
});
