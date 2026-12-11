import { randomUUID } from 'node:crypto';

import {
    queryRows,
    executeMutation,
} from '../../database/query.js';

import {
    assertCommunicationChannel,
} from '../communications.policy.js';

import {
    assertRecipientFingerprint,
    assertFingerprintVersion,
} from '../consent/consent.policy.js';

import {
    normalizeSuppression,
} from './suppression.policy.js';

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.commit !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'A transaction connection is required.',
        );
    }
}

function normalizeIdentity(input) {
    return Object.freeze({
        channel: assertCommunicationChannel(
            input.channel,
        ),
        fingerprint: assertRecipientFingerprint(
            input.fingerprint,
        ),
        fingerprintVersion: assertFingerprintVersion(
            input.fingerprintVersion,
        ),
    });
}

async function lockSuppression(record, connection) {
    requireTransaction(connection);

    const rows = await queryRows(
        `
        SELECT
            CAST(id AS CHAR) AS internal_id,
            public_id,
            source,
            is_active
        FROM communication_suppressions
        WHERE channel = ?
          AND recipient_fingerprint = ?
          AND fingerprint_version = ?
          AND suppression_scope = ?
          AND reason_code = ?
        LIMIT 1
        FOR UPDATE
        `,
        [
            record.channel,
            record.fingerprint,
            record.fingerprintVersion,
            record.scope,
            record.reason,
        ],
        connection,
    );

    if (rows.length !== 1) {
        throw new Error(
            'Suppression identity could not be resolved.',
        );
    }

    return rows[0];
}

async function appendSuppressionAssertion(
    suppressionId,
    source,
    connection,
) {
    requireTransaction(connection);

    const result = await executeMutation(
        `
        INSERT INTO communication_suppression_events (
            public_id,
            suppression_id,
            event_type,
            event_source,
            occurred_at
        )
        VALUES (
            ?,
            ?,
            'asserted',
            ?,
            UTC_TIMESTAMP(6)
        )
        `,
        [
            randomUUID(),
            suppressionId,
            source,
        ],
        connection,
    );

    if (result.affectedRows !== 1) {
        throw new Error(
            'Suppression history persistence failed.',
        );
    }
}

/**
 * Persist a recipient-wide suppression.
 *
 * The original source is preserved. Each subsequent
 * assertion records its own source in the history ledger.
 *
 * Callers must establish trusted provenance before calling
 * this internal repository operation.
 */
export async function persistRecipientSuppression(
    input,
    connection,
) {
    requireTransaction(connection);

    const record = normalizeSuppression(input);

    await executeMutation(
        `
        INSERT INTO communication_suppressions (
            public_id,
            channel,
            recipient_fingerprint,
            fingerprint_version,
            suppression_scope,
            reason_code,
            source,
            is_active,
            suppressed_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, 1, UTC_TIMESTAMP(6))
        ON DUPLICATE KEY UPDATE
            is_active = 1,
            expires_at = NULL,
            released_at = NULL
        `,
        [
            randomUUID(),
            record.channel,
            record.fingerprint,
            record.fingerprintVersion,
            record.scope,
            record.reason,
            record.source,
        ],
        connection,
    );

    const suppression = await lockSuppression(
        record,
        connection,
    );

    if (Number(suppression.is_active) !== 1) {
        throw new Error(
            'Suppression is not active.',
        );
    }

    await appendSuppressionAssertion(
        suppression.internal_id,
        record.source,
        connection,
    );

    return Object.freeze({
        suppressed: true,
        scope: record.scope,
        reason: record.reason,
    });
}

/**
 * Resolve active recipient-wide restrictions.
 *
 * This projection intentionally excludes internal IDs,
 * fingerprints and provenance details.
 */
export async function listActiveRecipientSuppressions(
    input,
    executor,
) {
    const identity = normalizeIdentity(input);

    const rows = await queryRows(
        `
        SELECT
            suppression_scope,
            reason_code
        FROM communication_suppressions
        WHERE channel = ?
          AND recipient_fingerprint = ?
          AND fingerprint_version = ?
          AND is_active = 1
          AND (
              expires_at IS NULL
              OR expires_at > UTC_TIMESTAMP(6)
          )
        ORDER BY id ASC
        `,
        [
            identity.channel,
            identity.fingerprint,
            identity.fingerprintVersion,
        ],
        executor,
    );

    return Object.freeze(
        rows.map((row) => Object.freeze({
            scope: row.suppression_scope,
            reason: row.reason_code,
        })),
    );
}

export function getSuppressionRepositoryCapabilities() {
    return Object.freeze({
        recipientWideSuppression: true,
        originalSourcePreserved: true,
        assertionHistory: true,
        transactionRequired: true,
        automaticRelease: false,
        historicalBackfill: false,
        releaseMutationReady: false,
    });
}
