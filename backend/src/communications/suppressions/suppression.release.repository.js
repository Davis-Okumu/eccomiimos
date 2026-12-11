import {
    queryRows,
    executeMutation,
} from '../../database/query.js';

import {
    normalizeCommunicationDatabaseId,
} from '../communications.policy.js';

import {
    inspectAdministrativeProvenance,
    appendAdministrativeReleaseEvent,
} from './suppression.history.repository.js';

import {
    normalizeAdministrativeSuppressionRelease,
    isAdministrativeSuppressionReleaseCandidate,
} from './suppression.release.policy.js';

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

/**
 * Internal, transaction-bound release candidate lookup.
 *
 * No recipient, fingerprint or internal database ID
 * is exposed through the returned projection.
 *
 * This repository does not establish authorization.
 */
export async function lockAdministrativeReleaseCandidate(
    input,
    connection,
) {
    requireTransaction(connection);

    const request =
        normalizeAdministrativeSuppressionRelease(input);

    const rows = await queryRows(
        `
        SELECT
            public_id,
            channel,
            suppression_scope,
            reason_code,
            source,
            CASE
                WHEN is_active = 1
                 AND (
                    expires_at IS NULL
                    OR expires_at > UTC_TIMESTAMP(6)
                 )
                THEN 1
                ELSE 0
            END AS active
        FROM communication_suppressions
        WHERE public_id = ?
        LIMIT 1
        FOR UPDATE
        `,
        [
            request.suppressionPublicId,
        ],
        connection,
    );

    if (rows.length === 0) {
        return null;
    }

    if (rows.length !== 1) {
        throw new Error(
            'Invalid suppression identity.',
        );
    }

    const row = rows[0];

    if (
        row.active !== 0 &&
        row.active !== 1
    ) {
        throw new Error(
            'Invalid suppression activity state.',
        );
    }

    const suppression = Object.freeze({
        publicId: row.public_id,
        channel: row.channel,
        scope: row.suppression_scope,
        reason: row.reason_code,
        source: row.source,
        active: row.active === 1,
    });

    return Object.freeze({
        ...suppression,
        releaseCandidate:
            isAdministrativeSuppressionReleaseCandidate(
                suppression,
            ),
    });
}

/**
 * Actual release is deliberately unavailable until
 * fresh administrator authorization, reauthentication,
 * provenance validation and transactional audit are
 * connected to the management service.
 */
export function getSuppressionReleaseRepositoryCapabilities() {
    return Object.freeze({
        transactionBoundLookup: true,
        rowLockRequested: true,
        safeProjection: true,
        administrativeCandidateInspection: true,
        internalReleasePersistence: true,
        internalReleaseHistoryPersistence: true,
        releaseMutationReady: false,
        historyMutationReady: false,
        authorizationReady: false,
        httpActivationReady: false,
    });
}

/**
 * Internal persistence primitive.
 *
 * The caller MUST establish fresh administrator authority,
 * reauthentication, fingerprint-key verification and
 * mandatory transactional audit.
 *
 * This operation is not a public management service.
 */
export async function persistAdministrativeSuppressionRelease(
    input,
    connection,
) {
    requireTransaction(connection);

    const request =
        normalizeAdministrativeSuppressionRelease(input);

    const candidate =
        await lockAdministrativeReleaseCandidate(
            request,
            connection,
        );

    if (!candidate) {
        return Object.freeze({
            released: false,
            changed: false,
            reason: 'not_found',
        });
    }

    if (
        candidate.reason !== 'administrative_block' ||
        candidate.source !== 'administrator'
    ) {
        return Object.freeze({
            released: false,
            changed: false,
            reason: 'release_not_permitted',
        });
    }

    if (!candidate.releaseCandidate) {
        return Object.freeze({
            released: false,
            changed: false,
            reason: 'not_active',
        });
    }

    const rows = await queryRows(
        `
        SELECT CAST(id AS CHAR) AS internal_id
        FROM communication_suppressions
        WHERE public_id = ?
        LIMIT 1
        FOR UPDATE
        `,
        [request.suppressionPublicId],
        connection,
    );

    if (rows.length !== 1) {
        throw new Error(
            'Suppression identity changed unexpectedly.',
        );
    }

    const suppressionId =
        normalizeCommunicationDatabaseId(
            rows[0].internal_id,
        );

    const provenance =
        await inspectAdministrativeProvenance(
            suppressionId,
            connection,
        );

    if (!provenance.eligible) {
        return Object.freeze({
            released: false,
            changed: false,
            reason: 'provenance_not_verified',
        });
    }

    const result = await executeMutation(
        `
        UPDATE communication_suppressions
        SET
            is_active = 0,
            released_at = UTC_TIMESTAMP(6)
        WHERE id = ?
          AND public_id = ?
          AND reason_code = 'administrative_block'
          AND source = 'administrator'
          AND is_active = 1
          AND (
              expires_at IS NULL
              OR expires_at > UTC_TIMESTAMP(6)
          )
        `,
        [
            suppressionId,
            request.suppressionPublicId,
        ],
        connection,
    );

    if (result.affectedRows !== 1) {
        throw new Error(
            'Suppression release state transition failed.',
        );
    }

    const event =
        await appendAdministrativeReleaseEvent(
            suppressionId,
            connection,
        );

    return Object.freeze({
        suppressionPublicId:
            request.suppressionPublicId,

        released: true,
        changed: true,
        reason: 'released',
        historyEventPublicId: event.publicId,
    });
}
