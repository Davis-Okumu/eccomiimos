import {
    isIP,
} from 'node:net';

import {
    queryOne,
    executeMutation,
} from '../../database/index.js';

import {
    getIdentityTables,
} from './auth.repository.js';

import {
    getPasswordResetPolicy,
} from './password-reset.policy.js';

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function'
    ) {
        throw new TypeError(
            'Transaction connection required.',
        );
    }
}

function assertAccountId(accountId) {
    if (
        !/^[1-9]\d*$/.test(
            String(accountId),
        )
    ) {
        throw new TypeError(
            'Invalid account identifier.',
        );
    }
}

function assertTokenHash(tokenHash) {
    if (
        typeof tokenHash !== 'string' ||
        !/^[a-f0-9]{64}$/.test(tokenHash)
    ) {
        throw new TypeError(
            'Invalid reset token hash.',
        );
    }
}

function assertResetPublicId(publicId) {
    if (
        typeof publicId !== 'string' ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
            .test(publicId)
    ) {
        throw new TypeError(
            'Invalid password reset identifier.',
        );
    }
}

function normalizeRequestedIp(ipAddress) {
    if (
        typeof ipAddress !== 'string' ||
        isIP(ipAddress) === 0
    ) {
        return null;
    }

    return ipAddress;
}

/**
 * Call only after acquiring the account row lock.
 * Includes consumed and invalidated requests so
 * issuing a new token cannot reset the request limit.
 */
export function getPasswordResetRequestStatistics(
    actorType,
    accountId,
    connection,
) {
    requireTransaction(connection);
    assertAccountId(accountId);

    const {
        prefix,
        owner,
    } = getIdentityTables(actorType);

    const policy =
        getPasswordResetPolicy(actorType);

    return queryOne(
        `SELECT
            COUNT(*) AS request_count,
            COALESCE(
                MAX(
                    created_at >
                    TIMESTAMPADD(
                        SECOND,
                        -?,
                        UTC_TIMESTAMP(6)
                    )
                ),
                0
            ) AS cooldown_active
         FROM ${prefix}_password_resets
         WHERE ${owner} = ?
           AND created_at >
               TIMESTAMPADD(
                   SECOND,
                   -?,
                   UTC_TIMESTAMP(6)
               )`,
        [
            policy.resendCooldownSeconds,
            accountId,
            policy.requestWindowSeconds,
        ],
        connection,
    );
}

/**
 * Invalidate all unused reset tokens belonging
 * to the specified account.
 */
export function invalidatePasswordResetTokens(
    actorType,
    accountId,
    connection,
) {
    requireTransaction(connection);
    assertAccountId(accountId);

    const {
        prefix,
        owner,
    } = getIdentityTables(actorType);

    return executeMutation(
        `UPDATE ${prefix}_password_resets
         SET invalidated_at = UTC_TIMESTAMP(6)
         WHERE ${owner} = ?
           AND consumed_at IS NULL
           AND invalidated_at IS NULL`,
        [accountId],
        connection,
    );
}

/**
 * Persist the token hash only.
 * The plaintext token must never enter this repository.
 */
export function insertPasswordResetToken(
    actorType,
    {
        publicId,
        accountId,
        tokenHash,
        requestedIp = null,
    },
    connection,
) {
    requireTransaction(connection);
    assertAccountId(accountId);
    assertTokenHash(tokenHash);
    assertResetPublicId(publicId);

    const {
        prefix,
        owner,
    } = getIdentityTables(actorType);

    const policy =
        getPasswordResetPolicy(actorType);

    return executeMutation(
        `INSERT INTO ${prefix}_password_resets (
            public_id,
            ${owner},
            token_hash,
            requested_ip,
            expires_at,
            created_at
         ) VALUES (
            ?,
            ?,
            ?,
            INET6_ATON(?),
            TIMESTAMPADD(
                SECOND,
                ?,
                UTC_TIMESTAMP(6)
            ),
            UTC_TIMESTAMP(6)
         )`,
        [
            publicId,
            accountId,
            tokenHash,
            normalizeRequestedIp(requestedIp),
            policy.ttlSeconds,
        ],
        connection,
    );
}

/**
 * Non-locking lookup used only to identify the owner.
 * This result must never authorize a password change.
 */
export function findPasswordResetOwner(
    actorType,
    tokenHash,
    executor,
) {
    assertTokenHash(tokenHash);

    const {
        prefix,
        owner,
    } = getIdentityTables(actorType);

    return queryOne(
        `SELECT
            ${owner} AS account_id
         FROM ${prefix}_password_resets
         WHERE token_hash = ?
           AND consumed_at IS NULL
           AND invalidated_at IS NULL
           AND expires_at > UTC_TIMESTAMP(6)`,
        [tokenHash],
        executor,
    );
}

/**
 * Lock ordering:
 * 1. Identify the owner without locking.
 * 2. Lock the account row.
 * 3. Lock and revalidate the reset token.
 */
export function lockPasswordResetToken(
    actorType,
    accountId,
    tokenHash,
    connection,
) {
    requireTransaction(connection);
    assertAccountId(accountId);
    assertTokenHash(tokenHash);

    const {
        prefix,
        owner,
    } = getIdentityTables(actorType);

    return queryOne(
        `SELECT
            id,
            public_id,
            ${owner} AS account_id,
            token_hash,
            expires_at,
            consumed_at,
            invalidated_at,
            created_at,
            (
                expires_at > UTC_TIMESTAMP(6)
            ) AS is_unexpired
         FROM ${prefix}_password_resets
         WHERE ${owner} = ?
           AND token_hash = ?
           AND consumed_at IS NULL
           AND invalidated_at IS NULL
           AND expires_at > UTC_TIMESTAMP(6)
         FOR UPDATE`,
        [
            accountId,
            tokenHash,
        ],
        connection,
    );
}

/**
 * Consume the token inside the same transaction
 * that updates the password and revokes sessions.
 */
export function consumePasswordResetToken(
    actorType,
    accountId,
    publicId,
    tokenHash,
    connection,
) {
    requireTransaction(connection);
    assertAccountId(accountId);
    assertResetPublicId(publicId);
    assertTokenHash(tokenHash);

    const {
        prefix,
        owner,
    } = getIdentityTables(actorType);

    return executeMutation(
        `UPDATE ${prefix}_password_resets
         SET consumed_at = UTC_TIMESTAMP(6)
         WHERE ${owner} = ?
           AND public_id = ?
           AND token_hash = ?
           AND consumed_at IS NULL
           AND invalidated_at IS NULL
           AND expires_at > UTC_TIMESTAMP(6)`,
        [
            accountId,
            publicId,
            tokenHash,
        ],
        connection,
    );
}

/**
 * Update the password using optimistic version
 * enforcement in addition to the account row lock.
 *
 * This operation deliberately preserves MFA
 * configuration and email verification state.
 */
export function updateRecoveredAccountPassword(
    actorType,
    {
        accountId,
        accountVersion,
        passwordHash,
    },
    connection,
) {
    requireTransaction(connection);
    assertAccountId(accountId);

    if (
        !/^[1-9]\d*$/.test(
            String(accountVersion),
        ) ||
        typeof passwordHash !== 'string' ||
        !passwordHash.startsWith('$argon2id$') ||
        passwordHash.length > 255
    ) {
        throw new TypeError(
            'Invalid password update parameters.',
        );
    }

    const {
        accounts,
    } = getIdentityTables(actorType);

    return executeMutation(
        `UPDATE ${accounts}
         SET password_hash = ?,
             password_changed_at = UTC_TIMESTAMP(6),
             must_change_password = 0,
             failed_login_attempts = 0,
             locked_until = NULL,
             row_version = row_version + 1,
             updated_at = UTC_TIMESTAMP(6)
         WHERE id = ?
           AND row_version = ?
           AND status = 'active'
           AND archived_at IS NULL
           AND email_verified_at IS NOT NULL
           AND password_hash IS NOT NULL`,
        [
            passwordHash,
            accountId,
            accountVersion,
        ],
        connection,
    );
}

/**
 * Invalidate outstanding authentication codes
 * after a successful password recovery.
 */
export function invalidateAccountAuthenticationCodes(
    actorType,
    accountId,
    connection,
) {
    requireTransaction(connection);
    assertAccountId(accountId);

    const {
        prefix,
        owner,
    } = getIdentityTables(actorType);

    return executeMutation(
        `UPDATE ${prefix}_auth_codes
         SET invalidated_at = UTC_TIMESTAMP(6)
         WHERE ${owner} = ?
           AND consumed_at IS NULL
           AND invalidated_at IS NULL`,
        [accountId],
        connection,
    );
}
