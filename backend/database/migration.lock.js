export async function acquireMigrationLock(
    connection,
    settings,
) {
    const [rows] = await connection.execute(
        'SELECT GET_LOCK(?, ?) AS acquired',
        [
            settings.lockName,
            settings.lockTimeoutSeconds,
        ],
    );

    if (Number(rows[0]?.acquired) !== 1) {
        throw new Error(
            'Could not acquire the database migration lock.',
        );
    }
}

export async function assertMigrationLock(
    connection,
    settings,
) {
    const [rows] = await connection.execute(
        `
            SELECT
                IS_USED_LOCK(?) = CONNECTION_ID()
                AS owned
        `,
        [settings.lockName],
    );

    if (Number(rows[0]?.owned) !== 1) {
        throw new Error(
            'Database migration lock ownership was lost.',
        );
    }
}

export async function releaseMigrationLock(
    connection,
    settings,
) {
    const [rows] = await connection.execute(
        'SELECT RELEASE_LOCK(?) AS released',
        [settings.lockName],
    );

    if (Number(rows[0]?.released) !== 1) {
        throw new Error(
            'Migration lock could not be released normally.',
        );
    }
}

export async function withMigrationLock(
    connection,
    settings,
    operation,
) {
    await acquireMigrationLock(
        connection,
        settings,
    );

    let operationFailed = false;

    try {
        return await operation();
    } catch (error) {
        operationFailed = true;
        throw error;
    } finally {
        try {
            await releaseMigrationLock(
                connection,
                settings,
            );
        } catch (error) {
            connection.destroy();

            if (!operationFailed) {
                throw error;
            }
        }
    }
}
