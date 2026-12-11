import {
    queryOne,
    executeMutation,
} from '../../database/index.js';

import {
    COMMERCIAL_PROOF_POLICY,
    assertProofHash,
} from './commercial.proof.policy.js';

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function'
    ) {
        throw new TypeError(
            'Originating transaction executor required.',
        );
    }
}

export function insertCommercialAuthorizationProof(
    input,
    connection,
) {
    requireTransaction(connection);

    return executeMutation(
        `INSERT INTO commercial_authorization_proofs (
            public_id,
            token_hash,
            administrator_id,
            session_id,
            session_binding_hash,
            operation,
            resource_public_id,
            resource_version,
            intent_hash,
            issued_at,
            expires_at,
            issuance_request_id
        ) VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?, ?,
            UTC_TIMESTAMP(6),
            TIMESTAMPADD(
                SECOND,
                ?,
                UTC_TIMESTAMP(6)
            ),
            ?
        )`,
        [
            input.publicId,
            assertProofHash(input.tokenHash),
            input.administratorId,
            input.sessionId,
            assertProofHash(input.sessionBindingHash),
            input.operation,
            input.resourceId,
            input.resourceVersion,
            assertProofHash(input.intentHash),
            COMMERCIAL_PROOF_POLICY.lifetimeSeconds,
            input.requestId,
        ],
        connection,
    );
}

export function lockCommercialAuthorizationProof(
    tokenHash,
    connection,
) {
    requireTransaction(connection);

    return queryOne(
        `SELECT
            CAST(id AS CHAR) AS id,
            public_id,
            CAST(administrator_id AS CHAR)
                AS administrator_id,
            CAST(session_id AS CHAR)
                AS session_id,
            session_binding_hash,
            operation,
            resource_public_id,
            CAST(resource_version AS CHAR)
                AS resource_version,
            intent_hash,
            issued_at,
            expires_at,
            consumed_at,
            revoked_at,
            expires_at <= UTC_TIMESTAMP(6)
                AS is_expired
         FROM commercial_authorization_proofs
         WHERE token_hash = ?
         FOR UPDATE`,
        [assertProofHash(tokenHash)],
        connection,
    );
}

export function consumeCommercialAuthorizationProof(
    input,
    connection,
) {
    requireTransaction(connection);

    return executeMutation(
        `UPDATE commercial_authorization_proofs
         SET
            consumed_at = UTC_TIMESTAMP(6),
            consumption_request_id = ?
         WHERE id = ?
           AND administrator_id = ?
           AND session_id = ?
           AND session_binding_hash = ?
           AND operation = ?
           AND resource_public_id = ?
           AND resource_version = ?
           AND intent_hash = ?
           AND consumed_at IS NULL
           AND revoked_at IS NULL
           AND expires_at > UTC_TIMESTAMP(6)`,
        [
            input.requestId,
            input.id,
            input.administratorId,
            input.sessionId,
            input.sessionBindingHash,
            input.operation,
            input.resourceId,
            input.resourceVersion,
            input.intentHash,
        ],
        connection,
    );
}

export function revokeCommercialSessionProofs(
    input,
    connection,
) {
    requireTransaction(connection);

    return executeMutation(
        `UPDATE commercial_authorization_proofs
         SET revoked_at = UTC_TIMESTAMP(6)
         WHERE administrator_id = ?
           AND session_id = ?
           AND consumed_at IS NULL
           AND revoked_at IS NULL
           AND expires_at > UTC_TIMESTAMP(6)`,
        [
            input.administratorId,
            input.sessionId,
        ],
        connection,
    );
}

export function revokeCommercialResourceProofs(
    input,
    connection,
) {
    requireTransaction(connection);

    return executeMutation(
        `UPDATE commercial_authorization_proofs
         SET revoked_at = UTC_TIMESTAMP(6)
         WHERE resource_public_id = ?
           AND resource_version = ?
           AND consumed_at IS NULL
           AND revoked_at IS NULL
           AND expires_at > UTC_TIMESTAMP(6)`,
        [
            input.resourceId,
            input.resourceVersion,
        ],
        connection,
    );
}

export function getCommercialProofExpirationSummary(
    connection,
) {
    requireTransaction(connection);

    return queryOne(
        `SELECT
            COUNT(*) AS total,
            COALESCE(SUM(
                consumed_at IS NOT NULL
            ), 0) AS consumed,
            COALESCE(SUM(
                revoked_at IS NOT NULL
            ), 0) AS revoked,
            COALESCE(SUM(
                consumed_at IS NULL
                AND revoked_at IS NULL
                AND expires_at <= UTC_TIMESTAMP(6)
            ), 0) AS expired,
            COALESCE(SUM(
                consumed_at IS NULL
                AND revoked_at IS NULL
                AND expires_at > UTC_TIMESTAMP(6)
            ), 0) AS active
         FROM commercial_authorization_proofs`,
        [],
        connection,
    );
}
