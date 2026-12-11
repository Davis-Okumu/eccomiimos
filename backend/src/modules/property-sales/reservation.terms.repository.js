import { randomUUID } from 'node:crypto';

import {
    queryOne,
    executeMutation,
} from '../../database/index.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
    normalizeCurrency,
    normalizeMoney,
    assertPositiveMoney,
    moneyUnits,
} from './commercial.policy.js';

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function'
    ) {
        throw new TypeError(
            'Transaction executor required.',
        );
    }
}

export async function recordReservationTerms(
    input,
    connection,
) {
    requireTransaction(connection);

    const reservationId =
        normalizePublicId(input.reservationId);

    const offerId =
        normalizePublicId(input.offerId);

    const administratorId =
        normalizeDatabaseId(input.administratorId);

    const amount =
        assertPositiveMoney(input.agreedAmount);

    const deposit =
        normalizeMoney(input.depositAmount);

    const currency =
        normalizeCurrency(input.currency);

    if (moneyUnits(deposit) > moneyUnits(amount)) {
        throw new Error(
            'Reservation deposit exceeds agreed amount.',
        );
    }

    const reservation = await queryOne(
        `SELECT
            CAST(r.id AS CHAR) AS id,
            CAST(r.offer_id AS CHAR) AS offer_id,
            CAST(r.deposit_amount AS CHAR) AS deposit_amount,
            r.currency,
            r.status,
            CAST(o.offer_amount AS CHAR) AS offer_amount
         FROM property_reservations r
         INNER JOIN property_offers o
            ON o.id = r.offer_id
         WHERE r.public_id = ?
           AND o.public_id = ?
           AND r.property_id = o.property_id
           AND r.client_id = o.client_id
           AND r.property_unit_id <=> o.property_unit_id
         FOR UPDATE`,
        [reservationId, offerId],
        connection,
    );

    if (
        !reservation ||
        reservation.status !== 'pending' ||
        reservation.currency !== currency ||
        moneyUnits(reservation.deposit_amount) !==
            moneyUnits(deposit)
    ) {
        throw new Error(
            'Reservation terms do not match reservation.',
        );
    }

    let negotiationId = null;

    if (input.negotiationId != null) {
        const negotiation = await queryOne(
            `SELECT
                CAST(id AS CHAR) AS id,
                CAST(amount AS CHAR) AS amount,
                currency,
                status
             FROM property_offer_negotiations
             WHERE public_id = ?
               AND offer_id = ?
             FOR UPDATE`,
            [
                normalizePublicId(input.negotiationId),
                reservation.offer_id,
            ],
            connection,
        );

        if (
            !negotiation ||
            negotiation.status !== 'accepted' ||
            negotiation.currency !== currency ||
            moneyUnits(negotiation.amount) !==
                moneyUnits(amount)
        ) {
            throw new Error(
                'Negotiated reservation terms are inconsistent.',
            );
        }

        negotiationId = negotiation.id;
    } else {
        if (
            moneyUnits(reservation.offer_amount) !==
                moneyUnits(amount)
        ) {
            throw new Error(
                'Original offer amount mismatch.',
            );
        }

        const acceptedNegotiation = await queryOne(
            `SELECT id
             FROM property_offer_negotiations
             WHERE offer_id = ?
               AND status = 'accepted'
             LIMIT 1
             FOR UPDATE`,
            [reservation.offer_id],
            connection,
        );

        if (acceptedNegotiation) {
            throw new Error(
                'Accepted negotiated terms must be preserved.',
            );
        }
    }

    const result = await executeMutation(
        `INSERT INTO property_reservation_terms (
            public_id,
            reservation_id,
            offer_id,
            negotiation_id,
            accepted_by_admin_id,
            agreed_amount,
            required_deposit,
            currency
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            randomUUID(),
            reservation.id,
            reservation.offer_id,
            negotiationId,
            administratorId,
            amount,
            deposit,
            currency,
        ],
        connection,
    );

    if (result.affectedRows !== 1) {
        throw new Error(
            'Reservation terms were not persisted.',
        );
    }

    return result;
}

export function lockReservationTerms(
    reservationId,
    connection,
) {
    requireTransaction(connection);

    return queryOne(
        `SELECT
            public_id,
            CAST(reservation_id AS CHAR) AS reservation_id,
            CAST(offer_id AS CHAR) AS offer_id,
            CAST(negotiation_id AS CHAR) AS negotiation_id,
            CAST(agreed_amount AS CHAR) AS agreed_amount,
            CAST(required_deposit AS CHAR) AS required_deposit,
            currency,
            created_at
         FROM property_reservation_terms
         WHERE reservation_id = ?
         FOR UPDATE`,
        [normalizeDatabaseId(reservationId)],
        connection,
    );
}
