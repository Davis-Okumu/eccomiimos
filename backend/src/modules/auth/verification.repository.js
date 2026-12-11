import {
    queryOne,
    executeMutation,
} from '../../database/index.js';

import {
    getIdentityTables,
} from './auth.repository.js';

import {
    VERIFICATION_PURPOSES,
    VERIFICATION_POLICY,
} from './verification.policy.js';

const PURPOSE =
    VERIFICATION_PURPOSES.EMAIL_VERIFICATION;

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function'
    ) {
        throw new TypeError(
            'A transaction connection is required.',
        );
    }
}

export function getVerificationRequestStatistics(
    actorType,
    accountId,
    connection,
) {
    requireTransaction(connection);

    const { prefix, owner } =
        getIdentityTables(actorType);

    return queryOne(
        `
        SELECT
            COUNT(*) AS request_count,

            COALESCE(
                MAX(
                    CASE
                        WHEN created_at >
                            TIMESTAMPADD(
                                SECOND,
                                ?,
                                UTC_TIMESTAMP(6)
                            )
                        THEN 1
                        ELSE 0
                    END
                ),
                0
            ) AS cooldown_active

        FROM ${prefix}_auth_codes

        WHERE ${owner} = ?
          AND purpose = ?
          AND created_at >= TIMESTAMPADD(
                SECOND,
                ?,
                UTC_TIMESTAMP(6)
          )
        `,
        [
            -VERIFICATION_POLICY.resendCooldownSeconds,
            accountId,
            PURPOSE,
            -VERIFICATION_POLICY.requestWindowSeconds,
        ],
        connection,
    );
}

export function invalidateEmailVerificationCodes(
    actorType,
    accountId,
    connection,
) {
    requireTransaction(connection);

    const { prefix, owner } =
        getIdentityTables(actorType);

    return executeMutation(
        `
        UPDATE ${prefix}_auth_codes

        SET invalidated_at = UTC_TIMESTAMP(6)

        WHERE ${owner} = ?
          AND purpose = ?
          AND consumed_at IS NULL
          AND invalidated_at IS NULL
        `,
        [
            accountId,
            PURPOSE,
        ],
        connection,
    );
}

export function insertEmailVerificationChallenge(
    actorType,
    {
        challengeId,
        accountId,
        codeHash,
        destination,
        maximumAttempts,
        ttlSeconds,
    },
    connection,
) {
    requireTransaction(connection);

    const { prefix, owner } =
        getIdentityTables(actorType);

    if (
        !Number.isSafeInteger(maximumAttempts) ||
        maximumAttempts < 1 ||
        maximumAttempts > 65535 ||
        !Number.isSafeInteger(ttlSeconds) ||
        ttlSeconds < 1
    ) {
        throw new TypeError(
            'Invalid verification challenge policy.',
        );
    }

    return executeMutation(
        `
        INSERT INTO ${prefix}_auth_codes (
            public_id,
            ${owner},
            purpose,
            code_hash,
            destination,
            attempt_count,
            max_attempts,
            expires_at,
            created_at
        )
        VALUES (
            ?,
            ?,
            ?,
            ?,
            ?,
            0,
            ?,
            TIMESTAMPADD(
                SECOND,
                ?,
                UTC_TIMESTAMP(6)
            ),
            UTC_TIMESTAMP(6)
        )
        `,
        [
            challengeId,
            accountId,
            PURPOSE,
            codeHash,
            destination,
            maximumAttempts,
            ttlSeconds,
        ],
        connection,
    );
}

export function lockEmailVerificationChallenge(
    actorType,
    accountId,
    challengeId,
    connection,
) {
    requireTransaction(connection);

    const { prefix, owner } =
        getIdentityTables(actorType);

    return queryOne(
        `
        SELECT
            id,
            public_id,
            ${owner} AS account_id,
            code_hash,
            destination,
            attempt_count,
            max_attempts,
            expires_at,
            consumed_at,
            invalidated_at,

            CASE
                WHEN expires_at > UTC_TIMESTAMP(6)
                THEN 1
                ELSE 0
            END AS is_unexpired

        FROM ${prefix}_auth_codes

        WHERE ${owner} = ?
          AND public_id = ?
          AND purpose = ?

        FOR UPDATE
        `,
        [
            accountId,
            challengeId,
            PURPOSE,
        ],
        connection,
    );
}

export function recordVerificationFailure(
    actorType,
    accountId,
    challengeId,
    connection,
) {
    requireTransaction(connection);

    const { prefix, owner } =
        getIdentityTables(actorType);

    return executeMutation(
        `
        UPDATE ${prefix}_auth_codes

        SET
            invalidated_at = CASE
                WHEN attempt_count + 1 >= max_attempts
                THEN UTC_TIMESTAMP(6)
                ELSE invalidated_at
            END,

            attempt_count = attempt_count + 1

        WHERE ${owner} = ?
          AND public_id = ?
          AND purpose = ?
          AND consumed_at IS NULL
          AND invalidated_at IS NULL
          AND expires_at > UTC_TIMESTAMP(6)
          AND attempt_count < max_attempts
        `,
        [
            accountId,
            challengeId,
            PURPOSE,
        ],
        connection,
    );
}

export function consumeEmailVerificationChallenge(
    actorType,
    accountId,
    challengeId,
    expectedHash,
    destination,
    connection,
) {
    requireTransaction(connection);

    const { prefix, owner } =
        getIdentityTables(actorType);

    return executeMutation(
        `
        UPDATE ${prefix}_auth_codes

        SET consumed_at = UTC_TIMESTAMP(6)

        WHERE ${owner} = ?
          AND public_id = ?
          AND purpose = ?
          AND code_hash = ?
          AND destination = ?
          AND consumed_at IS NULL
          AND invalidated_at IS NULL
          AND expires_at > UTC_TIMESTAMP(6)
          AND attempt_count < max_attempts
        `,
        [
            accountId,
            challengeId,
            PURPOSE,
            expectedHash,
            destination,
        ],
        connection,
    );
}

export function markAccountEmailVerified(
    actorType,
    accountId,
    expectedEmail,
    connection,
) {
    requireTransaction(connection);

    const { accounts } =
        getIdentityTables(actorType);

    return executeMutation(
        `
        UPDATE ${accounts}

        SET
            email_verified_at = UTC_TIMESTAMP(6),
            row_version = row_version + 1

        WHERE id = ?
          AND email = ?
          AND status = 'active'
          AND archived_at IS NULL
          AND email_verified_at IS NULL
          AND (
                locked_until IS NULL
                OR locked_until <= UTC_TIMESTAMP(6)
          )
        `,
        [
            accountId,
            expectedEmail,
        ],
        connection,
    );
}
