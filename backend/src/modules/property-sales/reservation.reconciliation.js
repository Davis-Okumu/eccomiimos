import {
    queryOne,
    queryRows,
    executeMutation,
} from '../../database/index.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
} from './commercial.policy.js';

const MAXIMUM_COMPETING_OFFERS = 1000;

export function createCompetingOfferReconciliation({
    recordCommercialAudit,
} = {}) {
    if (typeof recordCommercialAudit !== 'function') {
        throw new TypeError(
            'Commercial audit adapter required.',
        );
    }

    return async function reconcileCompetingOffers(
        input,
        connection,
    ) {
        if (
            !connection ||
            typeof connection.execute !== 'function'
        ) {
            throw new TypeError(
                'Transaction executor required.',
            );
        }

        const propertyId =
            normalizeDatabaseId(input.propertyId);

        const unitId = input.unitId == null
            ? null
            : normalizeDatabaseId(input.unitId);

        const acceptedOfferId =
            normalizeDatabaseId(input.acceptedOfferId);

        const administratorId =
            normalizeDatabaseId(input.administratorId);

        const reservationId =
            normalizePublicId(input.reservationId);

        const accepted = await queryOne(
            `SELECT o.id
             FROM property_offers o
             INNER JOIN property_reservations r
                ON r.offer_id = o.id
             WHERE o.id = ?
               AND o.property_id = ?
               AND o.property_unit_id <=> ?
               AND o.status = 'accepted'
               AND r.public_id = ?
               AND r.status = 'pending'
               AND r.property_id = o.property_id
               AND r.property_unit_id <=> o.property_unit_id
               AND r.client_id = o.client_id
             FOR UPDATE`,
            [
                acceptedOfferId,
                propertyId,
                unitId,
                reservationId,
            ],
            connection,
        );

        if (!accepted) {
            throw new Error(
                'Accepted offer and reservation mismatch.',
            );
        }

        const competing = await queryRows(
            `SELECT
                CAST(id AS CHAR) AS id,
                public_id,
                status,
                CAST(row_version AS CHAR) AS row_version,
                (
                    expires_at IS NOT NULL
                    AND expires_at <= UTC_TIMESTAMP(6)
                ) AS is_expired
             FROM property_offers
             WHERE property_id = ?
               AND id <> ?
               AND (
                   ? IS NULL
                   OR property_unit_id IS NULL
                   OR property_unit_id = ?
               )
               AND status IN ('pending', 'under_review')
             ORDER BY id ASC
             LIMIT 1001
             FOR UPDATE`,
            [
                propertyId,
                acceptedOfferId,
                unitId,
                unitId,
            ],
            connection,
        );

        if (
            competing.length >
                MAXIMUM_COMPETING_OFFERS
        ) {
            throw new Error(
                'Competing offer reconciliation limit exceeded.',
            );
        }

        for (const offer of competing) {
            const acceptedRound = await queryOne(
                `SELECT id
                 FROM property_offer_negotiations
                 WHERE offer_id = ?
                   AND status = 'accepted'
                 LIMIT 1
                 FOR UPDATE`,
                [offer.id],
                connection,
            );

            /*
             * Do not automatically override another
             * customer's accepted negotiated terms.
             */
            if (acceptedRound) {
                throw new Error(
                    'Competing accepted terms require reconciliation.',
                );
            }

            const status = Number(offer.is_expired) === 1
                ? 'expired'
                : 'rejected';

            await executeMutation(
                `UPDATE property_offer_negotiations
                 SET status = CASE
                        WHEN expires_at <= UTC_TIMESTAMP(6)
                            THEN 'expired'
                        ELSE 'superseded'
                     END,
                     responded_at = UTC_TIMESTAMP(6),
                     row_version = row_version + 1
                 WHERE offer_id = ?
                   AND status = 'pending'`,
                [offer.id],
                connection,
            );

            const result = await executeMutation(
                `UPDATE property_offers
                 SET status = ?,
                     assigned_admin_id = ?,
                     responded_at = UTC_TIMESTAMP(6),
                     row_version = row_version + 1
                 WHERE id = ?
                   AND row_version = ?
                   AND status IN ('pending', 'under_review')`,
                [
                    status,
                    administratorId,
                    offer.id,
                    offer.row_version,
                ],
                connection,
            );

            if (result.affectedRows !== 1) {
                throw new Error(
                    'Competing offer changed during reconciliation.',
                );
            }

            const audit = await recordCommercialAudit({
                authorizationContext:
                    input.authorizationContext,

                actorType: 'admin',
                actorId: administratorId,
                resourceType: 'property-offers',
                resourceId: offer.public_id,
                action: 'update',
                previousStatus: offer.status,
                nextStatus: status,
                operationCode: 'INVENTORY_RECONCILIATION',
            }, connection);

            if (!audit || audit.affectedRows !== 1) {
                throw new Error(
                    'Competing offer audit was not persisted.',
                );
            }
        }

        return true;
    };
}
