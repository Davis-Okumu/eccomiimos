import {
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

const interfaces = Object.freeze({
    admin: Object.freeze({
        accounts: 'administrators',
        prefix: 'admin',
        owner: 'administrator_id',
        roles: 'administrator_roles',
    }),
    client: Object.freeze({
        accounts: 'clients',
        prefix: 'client',
        owner: 'client_id',
        roles: 'client_roles',
    }),
});

export function getIdentityTables(actorType) {
    if (!Object.hasOwn(interfaces, actorType)) {
        throw new TypeError('Invalid identity interface.');
    }

    return interfaces[actorType];
}

export function findAccountByEmail(actorType, email, executor) {
    const { accounts } = getIdentityTables(actorType);

    return queryOne(
        `SELECT * FROM ${accounts} WHERE email = ?`,
        [email],
        executor,
    );
}

export function findAccountById(actorType, id, executor) {
    const { accounts } = getIdentityTables(actorType);

    return queryOne(
        `SELECT * FROM ${accounts} WHERE id = ?`,
        [id],
        executor,
    );
}

export function lockAccount(actorType, id, executor) {
    if (!executor) {
        throw new TypeError('Transaction connection required.');
    }

    const { accounts } = getIdentityTables(actorType);

    return queryOne(
        `SELECT * FROM ${accounts} WHERE id = ? FOR UPDATE`,
        [id],
        executor,
    );
}

export function listPasswordHistory(actorType, id, executor) {
    const { prefix, owner } = getIdentityTables(actorType);

    return queryRows(
        `SELECT password_hash
         FROM ${prefix}_password_history
         WHERE ${owner} = ?
         ORDER BY id DESC
         LIMIT 5`,
        [id],
        executor,
    );
}

export function recordPasswordHistory(
    actorType,
    id,
    passwordHash,
    executor,
) {
    const { prefix, owner } = getIdentityTables(actorType);

    return executeMutation(
        `INSERT INTO ${prefix}_password_history
         (${owner}, password_hash)
         VALUES (?, ?)`,
        [id, passwordHash],
        executor,
    );
}

export function recordLoginAttempt(
    actorType,
    {
        accountId = null,
        identifierHash,
        ipAddress = null,
        userAgent = null,
        outcome,
        failureCode = null,
        requestId = null,
    },
    executor,
) {
    const { prefix, owner } = getIdentityTables(actorType);

    return executeMutation(
        `INSERT INTO ${prefix}_login_attempts
         (${owner}, identifier_hash, ip_address,
          user_agent, outcome, failure_code, request_id)
         VALUES (?, ?, INET6_ATON(?), ?, ?, ?, ?)`,
        [
            accountId,
            identifierHash,
            ipAddress,
            userAgent?.slice(0, 512) ?? null,
            outcome,
            failureCode,
            requestId,
        ],
        executor,
    );
}