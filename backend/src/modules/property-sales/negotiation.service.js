import {
    publishBusinessNotification,
} from '../notifications/business-notification.service.js';

import {
    BUSINESS_NOTIFICATION_EVENTS,
} from '../notifications/business-notification.policy.js';

import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/index.js';

import {
    BadRequestError,
} from '../../errors/validation.error.js';

import {
    NotFoundError,
} from '../../errors/not-found.error.js';

import {
    COMMERCIAL_PERMISSIONS,
    normalizePublicId,
    normalizeDatabaseId,
    moneyUnits,
    isOpenOffer,
} from './commercial.policy.js';

import {
    lockOfferProperty,
    findClientOffer,
    findAdministratorOffer,
} from './offer.repository.js';

import {
    NEGOTIATION_LIMITS,
    validateCounterOffer,
    validateNegotiationResponse,
    validateNegotiationWithdrawal,
} from './negotiation.validation.js';

import {
    findNegotiationOfferLocator,
    lockNegotiationOffer,
    lockNegotiationRounds,
    closePendingNegotiation,
    insertNegotiation,
    bumpNegotiationOfferVersion,
    respondToNegotiation,
    withdrawNegotiation,
    listNegotiationHistory,
} from './negotiation.repository.js';

const TRANSACTION_OPTIONS = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

function requireFunction(value, name) {
    if (typeof value !== 'function') {
        throw new TypeError(`${name} is required.`);
    }
}

function assertAffected(result) {
    if (!result || result.affectedRows !== 1) {
        throw new BadRequestError(
            'Negotiation changed during the operation.',
        );
    }
}

function assertOfferVersion(offer, expectedVersion) {
    if (
        !isOpenOffer(offer.status) ||
        Number(offer.is_expired) !== 0 ||
        String(offer.row_version) !== expectedVersion
    ) {
        throw new BadRequestError(
            'Offer is closed, expired or has changed.',
        );
    }
}

function assertPropertyAvailable(property) {
    if (
        !property ||
        property.status !== 'available' ||
        property.visibility !== 'public' ||
        property.archived_at !== null ||
        Number(property.is_published) !== 1
    ) {
        throw new BadRequestError(
            'Property is unavailable for negotiation.',
        );
    }
}

function assertRounds(rounds) {
    if (
        !Array.isArray(rounds) ||
        rounds.length > NEGOTIATION_LIMITS.maximumRounds
    ) {
        throw new Error('Invalid negotiation history.');
    }

    if (
        rounds.filter(
            (round) => round.status === 'pending',
        ).length > 1
    ) {
        throw new Error(
            'Conflicting pending negotiation records.',
        );
    }
}

function findPendingRound(
    rounds,
    publicId,
    expectedVersion,
) {
    const round = rounds.find(
        (item) => item.public_id === publicId,
    );

    if (!round) {
        throw new NotFoundError(
            'Counteroffer not found.',
        );
    }

    if (
        round.status !== 'pending' ||
        Number(round.is_expired) !== 0 ||
        String(round.row_version) !== expectedVersion
    ) {
        throw new BadRequestError(
            'Counteroffer is no longer available.',
        );
    }

    return round;
}

export function createNegotiationService({
    authorizeClient,
    authorizeAdministrator,
    recordNegotiationAudit,
    assertCommercialEligibility,
} = {}) {
    requireFunction(
        authorizeClient,
        'Client authorization',
    );

    requireFunction(
        authorizeAdministrator,
        'Administrator authorization',
    );

    requireFunction(
        recordNegotiationAudit,
        'Transactional negotiation audit',
    );

    requireFunction(
        assertCommercialEligibility,
        'Commercial eligibility adapter',
    );

    async function resolveAdministrator(
        context,
        permission,
    ) {
        const actor = await authorizeAdministrator(
            context,
            permission,
            { requiredScope: 'all' },
        );

        return normalizeDatabaseId(
            actor?.administratorId,
        );
    }

    async function resolveClient(context) {
        const actor = await authorizeClient(context);

        return normalizeDatabaseId(actor?.clientId);
    }

    async function lockContext(
        offerPublicId,
        clientId,
        connection,
    ) {
        const locator = await findNegotiationOfferLocator(
            offerPublicId,
            connection,
        );

        if (!locator) {
            throw new NotFoundError('Offer not found.');
        }

        const property = await lockOfferProperty(
            locator.propertyPublicId,
            connection,
        );

        if (!property) {
            throw new NotFoundError('Offer not found.');
        }

        const offer = await lockNegotiationOffer(
            offerPublicId,
            property.id,
            connection,
        );

        if (
            !offer ||
            (
                clientId !== null &&
                String(offer.client_id) !== clientId
            )
        ) {
            throw new NotFoundError('Offer not found.');
        }

        const rounds = await lockNegotiationRounds(
            offer.id,
            connection,
        );

        assertRounds(rounds);

        return { property, offer, rounds };
    }

    async function assertEligibility(
        state,
        amount,
        currency,
        connection,
    ) {
        assertPropertyAvailable(state.property);

        if (
            currency !== state.offer.currency ||
            currency !== state.property.currency
        ) {
            throw new BadRequestError(
                'Negotiation currency mismatch.',
            );
        }

        if (
            state.property.minimum_price !== null &&
            moneyUnits(amount) <
                moneyUnits(state.property.minimum_price)
        ) {
            throw new BadRequestError(
                'Negotiation does not satisfy pricing requirements.',
            );
        }

        const confirmed =
            await assertCommercialEligibility({
                property: state.property,
                offer: state.offer,
                amount,
                currency,
            }, connection);

        if (confirmed !== true) {
            throw new BadRequestError(
                'Commercial eligibility not confirmed.',
            );
        }
    }

    async function audit(event, connection) {
        const result = await recordNegotiationAudit(
            Object.freeze(event),
            connection,
        );

        if (!result || result.affectedRows !== 1) {
            throw new Error(
                'Negotiation audit was not persisted.',
            );
        }
    }

    return Object.freeze({
        async listForClient(context, offerId) {
            const clientId = await resolveClient(context);
            const publicId = normalizePublicId(offerId);

            const offer = await findClientOffer(
                publicId,
                clientId,
            );

            if (!offer) {
                throw new NotFoundError('Offer not found.');
            }

            return listNegotiationHistory(
                publicId,
                clientId,
            );
        },

        async listForAdministrator(context, offerId) {
            await resolveAdministrator(
                context,
                COMMERCIAL_PERMISSIONS.READ,
            );

            const publicId = normalizePublicId(offerId);

            if (!await findAdministratorOffer(publicId)) {
                throw new NotFoundError('Offer not found.');
            }

            return listNegotiationHistory(
                publicId,
                null,
            );
        },

        async propose(context, offerId, body) {
            const administratorId =
                await resolveAdministrator(
                    context,
                    COMMERCIAL_PERMISSIONS.UPDATE,
                );

            const publicId = normalizePublicId(offerId);
            const input = validateCounterOffer(body);

            return withTransaction(async (connection) => {
                const state = await lockContext(
                    publicId,
                    null,
                    connection,
                );

                assertOfferVersion(
                    state.offer,
                    input.offerRowVersion,
                );

                if (
                    state.rounds.length >=
                        NEGOTIATION_LIMITS.maximumRounds
                ) {
                    throw new BadRequestError(
                        'Negotiation round limit reached.',
                    );
                }

                if (
                    state.rounds.some(
                        (round) => round.status === 'accepted',
                    )
                ) {
                    throw new BadRequestError(
                        'Negotiated terms have already been accepted.',
                    );
                }

                await assertEligibility(
                    state,
                    input.amount,
                    input.currency,
                    connection,
                );

                for (const round of state.rounds) {
                    if (round.status !== 'pending') {
                        continue;
                    }

                    const nextStatus =
                        Number(round.is_expired) === 1
                            ? 'expired'
                            : 'superseded';

                    assertAffected(
                        await closePendingNegotiation(
                            round.id,
                            nextStatus,
                            connection,
                        ),
                    );

                    await audit({
                        authorizationContext: context,
                        actorType: 'admin',
                        actorId: administratorId,
                        offerId: publicId,
                        negotiationId: round.public_id,
                        action: nextStatus,
                        previousStatus: 'pending',
                        nextStatus,
                    }, connection);
                }

                const sequenceNumber =
                    state.rounds.length === 0
                        ? 1
                        : Number(
                            state.rounds.at(-1).sequence_number,
                        ) + 1;

                const negotiationId =
                    await insertNegotiation({
                        offerId: state.offer.id,
                        administratorId,
                        sequenceNumber,
                        amount: input.amount,
                        currency: input.currency,
                        message: input.message,
                    }, connection);

                assertAffected(
                    await bumpNegotiationOfferVersion(
                        state.offer.id,
                        input.offerRowVersion,
                        connection,
                    ),
                );

                await audit({
                    authorizationContext: context,
                    actorType: 'admin',
                    actorId: administratorId,
                    offerId: publicId,
                    negotiationId,
                    action: 'propose',
                    previousStatus: null,
                    nextStatus: 'pending',
                }, connection);

                await publishBusinessNotification({
                    eventName:
                        BUSINESS_NOTIFICATION_EVENTS.PROPERTY_OFFER_UPDATED,

                    clientId: state.offer.client_id,
                    subjectPublicId: publicId,
                    occurrence: `proposal-${sequenceNumber}`,
                }, connection);

                return Object.freeze({
                    negotiationId,
                    offerId: publicId,
                    sequenceNumber,
                    status: 'pending',
                    offerRowVersion: (
                        BigInt(input.offerRowVersion) + 1n
                    ).toString(),
                });
            }, TRANSACTION_OPTIONS);
        },

        async respond(
            context,
            offerId,
            negotiationId,
            body,
        ) {
            const clientId = await resolveClient(context);
            const publicId = normalizePublicId(offerId);
            const roundId = normalizePublicId(negotiationId);
            const input = validateNegotiationResponse(body);

            return withTransaction(async (connection) => {
                const state = await lockContext(
                    publicId,
                    clientId,
                    connection,
                );

                assertOfferVersion(
                    state.offer,
                    input.offerRowVersion,
                );

                const round = findPendingRound(
                    state.rounds,
                    roundId,
                    input.negotiationRowVersion,
                );

                if (input.decision === 'accepted') {
                    await assertEligibility(
                        state,
                        round.amount,
                        round.currency,
                        connection,
                    );
                }

                assertAffected(
                    await respondToNegotiation({
                        decision: input.decision,
                        clientId,
                        negotiationId: round.id,
                        offerId: state.offer.id,
                        rowVersion: input.negotiationRowVersion,
                    }, connection),
                );

                assertAffected(
                    await bumpNegotiationOfferVersion(
                        state.offer.id,
                        input.offerRowVersion,
                        connection,
                    ),
                );

                await audit({
                    authorizationContext: context,
                    actorType: 'client',
                    actorId: clientId,
                    offerId: publicId,
                    negotiationId: roundId,
                    action: input.decision,
                    previousStatus: 'pending',
                    nextStatus: input.decision,
                }, connection);

                return Object.freeze({
                    offerId: publicId,
                    negotiationId: roundId,
                    status: input.decision,
                    reservationCreated: false,
                    offerRowVersion: (
                        BigInt(input.offerRowVersion) + 1n
                    ).toString(),
                });
            }, TRANSACTION_OPTIONS);
        },

        async withdraw(
            context,
            offerId,
            negotiationId,
            body,
        ) {
            const administratorId =
                await resolveAdministrator(
                    context,
                    COMMERCIAL_PERMISSIONS.UPDATE,
                );

            const publicId = normalizePublicId(offerId);
            const roundId = normalizePublicId(negotiationId);
            const input = validateNegotiationWithdrawal(body);

            return withTransaction(async (connection) => {
                const state = await lockContext(
                    publicId,
                    null,
                    connection,
                );

                assertOfferVersion(
                    state.offer,
                    input.offerRowVersion,
                );

                const round = findPendingRound(
                    state.rounds,
                    roundId,
                    input.negotiationRowVersion,
                );

                assertAffected(
                    await withdrawNegotiation({
                        administratorId,
                        negotiationId: round.id,
                        offerId: state.offer.id,
                        rowVersion: input.negotiationRowVersion,
                    }, connection),
                );

                assertAffected(
                    await bumpNegotiationOfferVersion(
                        state.offer.id,
                        input.offerRowVersion,
                        connection,
                    ),
                );

                await audit({
                    authorizationContext: context,
                    actorType: 'admin',
                    actorId: administratorId,
                    offerId: publicId,
                    negotiationId: roundId,
                    action: 'withdraw',
                    previousStatus: 'pending',
                    nextStatus: 'withdrawn',
                }, connection);

                await publishBusinessNotification({
                    eventName:
                        BUSINESS_NOTIFICATION_EVENTS.PROPERTY_OFFER_UPDATED,

                    clientId: state.offer.client_id,
                    subjectPublicId: publicId,
                    occurrence: `withdrawal-${roundId}`,
                }, connection);

                return Object.freeze({
                    offerId: publicId,
                    negotiationId: roundId,
                    status: 'withdrawn',
                    offerRowVersion: (
                        BigInt(input.offerRowVersion) + 1n
                    ).toString(),
                });
            }, TRANSACTION_OPTIONS);
        },
    });
}

export const NEGOTIATION_CAPABILITIES = Object.freeze({
    immutableOriginalOfferAmount: true,
    administratorCounterOffer: true,
    customerAcceptance: true,
    customerRejection: true,
    administratorWithdrawal: true,
    negotiationHistory: true,
    optimisticConcurrency: true,
    transactionalAuditRequired: true,
    commercialEligibilityRequired: true,
    reservationCreation: false,
    activationReady: false,
});
