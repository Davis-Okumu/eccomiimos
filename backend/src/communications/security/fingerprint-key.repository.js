import {
    queryOne,
    executeMutation,
} from '../../database/query.js';

const SUPPORTED_VERSION = 1;

function assertVersion(version) {
    if (version !== SUPPORTED_VERSION) {
        throw new TypeError(
            'Unsupported fingerprint key version.',
        );
    }

    return version;
}

function assertVerifier(verifier) {
    if (
        typeof verifier !== 'string' ||
        !/^[a-f0-9]{64}$/.test(verifier)
    ) {
        throw new TypeError(
            'Invalid fingerprint key verifier.',
        );
    }

    return verifier;
}

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.commit !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'Transaction connection is required.',
        );
    }
}

export async function findFingerprintKeyIdentity(
    version,
    connection,
    { lock = false } = {},
) {
    requireTransaction(connection);

    assertVersion(version);

    if (typeof lock !== 'boolean') {
        throw new TypeError('Invalid lock option.');
    }

    const lockClause = lock ? ' FOR UPDATE' : '';

    const row = await queryOne(
        `
            SELECT
                fingerprint_version,
                key_verifier
            FROM communication_fingerprint_keys
            WHERE fingerprint_version = ?
            LIMIT 1
            ${lockClause}
        `,
        [version],
        connection,
    );

    if (!row) {
        return null;
    }

    return Object.freeze({
        version: assertVersion(
            Number(row.fingerprint_version),
        ),
        verifier: assertVerifier(
            row.key_verifier,
        ),
    });
}

export async function hasExistingFingerprintRecords(
    connection,
) {
    requireTransaction(connection);

    const row = await queryOne(
        `
            SELECT
                EXISTS (
                    SELECT 1
                    FROM communication_recipient_consents
                    LIMIT 1
                ) AS has_consents,

                EXISTS (
                    SELECT 1
                    FROM communication_suppressions
                    LIMIT 1
                ) AS has_suppressions
        `,
        [],
        connection,
    );

    if (
        !row ||
        ![0, 1].includes(Number(row.has_consents)) ||
        ![0, 1].includes(Number(row.has_suppressions))
    ) {
        throw new Error(
            'Unable to establish fingerprint record state.',
        );
    }

    return (
        Number(row.has_consents) === 1 ||
        Number(row.has_suppressions) === 1
    );
}

export async function insertFingerprintKeyIdentity(
    { version, verifier },
    connection,
) {
    requireTransaction(connection);

    const result = await executeMutation(
        `
            INSERT INTO communication_fingerprint_keys (
                fingerprint_version,
                key_verifier
            )
            VALUES (?, ?)
        `,
        [
            assertVersion(version),
            assertVerifier(verifier),
        ],
        connection,
    );

    if (result.affectedRows !== 1) {
        throw new Error(
            'Fingerprint key registration failed.',
        );
    }

    return Object.freeze({
        version,
        registered: true,
    });
}
