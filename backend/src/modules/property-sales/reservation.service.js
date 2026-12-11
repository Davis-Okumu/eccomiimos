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
    normalizeDatabaseId,
    normalizePublicId,
    moneyUnits,
    isOpenOffer,
} from './commercial.policy.js';

import {
    validateOfferPagination,
} from './offer.validation.js';

import {
    lockOfferProperty,
    lockOfferClient,
    countPropertyUnits,
} from './offer.repository.js';

import {
    findNegotiationOfferLocator,
    lockNegotiationOffer,
    lockNegotiationRounds,
    closePendingNegotiation,
} from './negotiation.repository.js';

import {
    validateReservationAcceptance,
    validateReservationCancellation,
    validateExpirationBatchSize,
    resolveAcceptedTerms,
    assertReservationDeposit,
    assertReservationProperty,
    assertReservationVersion,
    assertReservationRelease,
} from './reservation.policy.js';

import {
    lockReservationUnit,
    findConflictingReservation,
    findCommercialInventoryConflict,
    findReservationForOffer,
    insertReservation,
    acceptReservationOffer,
    transitionPropertyInventory,
    transitionUnitInventory,
    findReservation,
    listReservations,
    findReservationLocator,
    lockReservation,
    releaseReservation,
    listExpiredReservationCandidates,
    findReservationConversion,
} from './reservation.repository.js';

const TRANSACTION_OPTIONS = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

function requireFunction(value, name) {
    if (typeof value !== 'function') {
        throw new TypeError(`${name} is required.`);
    }
}

function requireRecord(record, label) {
    if (!record) {
        throw new NotFoundError(`${label} not found.`);
    }

    return record;
}

function assertAffected(result) {
    if (!result || result.affectedRows !== 1) {
        throw new BadRequestError(
            'Commercial state changed during the operation.',
        );
    }
}

function assertNoCommercialConflict(result) {
    if (
        !result ||
        Number(result.has_sale) !== 0 ||
        Number(result.has_lease) !== 0
    ) {
        throw new BadRequestError(
            'Existing commercial records prevent this operation.',
        );
    }
}

export function createReservationService({
    authorizeClient,
    authorizeAdministrator,
    authorizeExpirationWorker,
    recordReservationAudit,
    assertCommercialEligibility,
    assertReservationPaymentReleaseAllowed,
    recordReservationTerms,
    reconcileCompetingOffers,
} = {}) {
    const dependencies = {
        authorizeClient,
        authorizeAdministrator,
        authorizeExpirationWorker,
        recordReservationAudit,
        assertCommercialEligibility,
        assertReservationPaymentReleaseAllowed,
        recordReservationTerms,
        reconcileCompetingOffers,
    };

    for (const [name, value] of Object.entries(dependencies)) {
        requireFunction(value, name);
    }

    async function resolveClient(context) {
        const actor = await authorizeClient(context);

        return normalizeDatabaseId(actor?.clientId);
    }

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

    async function audit(event, connection) {
        const result = await recordReservationAudit(
            Object.freeze(event),
            connection,
        );

        if (!result || result.affectedRows !== 1) {
            throw new Error(
                'Reservation audit persistence not confirmed.',
            );
        }
    }

    async function acceptOffer(
        context,
        offerPublicId,
        body,
    ) {
        const administratorId =
            await resolveAdministrator(
                context,
                COMMERCIAL_PERMISSIONS.UPDATE,
            );

        const offerId = normalizePublicId(
            offerPublicId,
        );

        const input =
            validateReservationAcceptance(body);

        return withTransaction(async (connection) => {
            const locator = requireRecord(
                await findNegotiationOfferLocator(
                    offerId,
                    connection,
                ),
                'Offer',
            );

            /*
             * Property-first locking serializes
             * commercial inventory changes.
             */
            const property = requireRecord(
                await lockOfferProperty(
                    locator.propertyPublicId,
                    connection,
                ),
                'Property',
            );

            assertReservationProperty(property);

            const offer = requireRecord(
                await lockNegotiationOffer(
                    offerId,
                    property.id,
                    connection,
                ),
                'Offer',
            );

            if (
                !isOpenOffer(offer.status) ||
                Number(offer.is_expired) !== 0 ||
                String(offer.row_version) !==
                    input.offerRowVersion
            ) {
                throw new BadRequestError(
                    'Offer is closed, expired or has changed.',
                );
            }

            requireRecord(
                await lockOfferClient(
                    offer.client_id,
                    connection,
                ),
                'Client',
            );

            const rounds = await lockNegotiationRounds(
                offer.id,
                connection,
            );

            const terms = resolveAcceptedTerms(
                offer,
                rounds,
                input.negotiationId,
            );

            assertReservationDeposit(
                input.depositAmount,
                terms.amount,
            );

            if (terms.currency !== property.currency) {
                throw new BadRequestError(
                    'Reservation currency mismatch.',
                );
            }

            if (
                property.minimum_price !== null &&
                moneyUnits(terms.amount) <
                    moneyUnits(property.minimum_price)
            ) {
                throw new BadRequestError(
                    'Accepted amount is below permitted pricing.',
                );
            }

            let unit = null;

            if (offer.property_unit_id !== null) {
                unit = requireRecord(
                    await lockReservationUnit(
                        property.id,
                        offer.property_unit_id,
                        connection,
                    ),
                    'Property unit',
                );

                if (
                    unit.status !== 'active' ||
                    Number(unit.is_available) !== 1 ||
                    unit.currency !== terms.currency
                ) {
                    throw new BadRequestError(
                        'Property unit is unavailable.',
                    );
                }
            } else {
                const count = await countPropertyUnits(
                    property.id,
                    connection,
                );

                if (
                    !count ||
                    Number(count.total) !== 0
                ) {
                    throw new BadRequestError(
                        'A property unit must be selected.',
                    );
                }
            }

            const unitId = unit?.id ?? null;

            if (
                await findReservationForOffer(
                    offer.id,
                    connection,
                )
            ) {
                throw new BadRequestError(
                    'Offer already has reservation history.',
                );
            }

            if (
                await findConflictingReservation(
                    property.id,
                    unitId,
                    connection,
                )
            ) {
                throw new BadRequestError(
                    'Inventory is already reserved.',
                );
            }

            assertNoCommercialConflict(
                await findCommercialInventoryConflict(
                    property.id,
                    unitId,
                    connection,
                ),
            );

            const eligible =
                await assertCommercialEligibility({
                    property,
                    offer,
                    unit,
                    amount: terms.amount,
                    currency: terms.currency,
                }, connection);

            if (eligible !== true) {
                throw new BadRequestError(
                    'Commercial eligibility not confirmed.',
                );
            }

            const reservationId =
                await insertReservation({
                    propertyId: property.id,
                    unitId,
                    clientId: offer.client_id,
                    offerId: offer.id,
                    depositAmount: input.depositAmount,
                    currency: terms.currency,
                    validityHours: input.validityHours,
                }, connection);

            /*
             * Mandatory immutable terms persistence.
             * The adapter must use this same transaction.
             */
            const termsResult =
                await recordReservationTerms({
                    reservationId,
                    offerId,
                    negotiationId: terms.negotiationId,
                    agreedAmount: terms.amount,
                    depositAmount: input.depositAmount,
                    currency: terms.currency,
                    administratorId,
                }, connection);

            assertAffected(termsResult);

            assertAffected(
                await acceptReservationOffer({
                    offerId: offer.id,
                    administratorId,
                    rowVersion: input.offerRowVersion,
                }, connection),
            );

            for (const round of rounds) {
                if (round.status !== 'pending') {
                    continue;
                }

                assertAffected(
                    await closePendingNegotiation(
                        round.id,
                        Number(round.is_expired) === 1
                            ? 'expired'
                            : 'superseded',
                        connection,
                    ),
                );
            }

            if (unit) {
                assertAffected(
                    await transitionUnitInventory({
                        propertyId: property.id,
                        unitId: unit.id,
                        rowVersion: unit.row_version,
                        previousStatus: 'active',
                        nextStatus: 'reserved',
                    }, connection),
                );
            } else {
                await transitionPropertyInventory({
                    propertyId: property.id,
                    previousStatus: 'available',
                    nextStatus: 'reserved',
                    administratorId,
                    reason: 'Commercial reservation created.',
                }, connection);
            }

            /*
             * Competing offers and negotiations must
             * be reconciled and audited transactionally.
             */
            const reconciled =
                await reconcileCompetingOffers({
                    authorizationContext: context,
                    administratorId,
                    propertyId: property.id,
                    unitId,
                    acceptedOfferId: offer.id,
                    reservationId,
                }, connection);

            if (reconciled !== true) {
                throw new Error(
                    'Competing offer reconciliation not confirmed.',
                );
            }

            await audit({
                authorizationContext: context,
                actorType: 'admin',
                actorId: administratorId,
                action: 'create',
                reservationId,
                offerId,
                previousStatus: null,
                nextStatus: 'pending',
            }, connection);

            const notificationReservation = requireRecord(
                await findReservation(
                    reservationId,
                    null,
                    connection,
                ),
                'Reservation',
            );

            await publishBusinessNotification({
                eventName:
                    BUSINESS_NOTIFICATION_EVENTS.PROPERTY_RESERVATION_UPDATED,

                clientId: offer.client_id,
                subjectPublicId: reservationId,
                occurrence: 'created',
            }, connection);

            return notificationReservation;
        }, TRANSACTION_OPTIONS);
    }

    async function release({
        context,
        actorType,
        actorId,
        reservationId,
        clientId,
        rowVersion,
        reason,
        nextStatus,
    }) {
        return withTransaction(async (connection) => {
            const locator = requireRecord(
                await findReservationLocator(
                    reservationId,
                    clientId,
                    connection,
                ),
                'Reservation',
            );

            const property = requireRecord(
                await lockOfferProperty(
                    locator.propertyPublicId,
                    connection,
                ),
                'Property',
            );

            const reservation = requireRecord(
                await lockReservation(
                    reservationId,
                    property.id,
                    clientId,
                    connection,
                ),
                'Reservation',
            );

            assertReservationVersion(
                reservation,
                rowVersion,
            );

            assertReservationRelease(
                reservation,
                nextStatus,
            );

            if (
                await findReservationConversion(
                    reservation.id,
                    connection,
                )
            ) {
                throw new BadRequestError(
                    'Reservation has commercial conversion history.',
                );
            }

            const paymentReleaseAllowed =
                await assertReservationPaymentReleaseAllowed({
                    reservation,
                    nextStatus,
                }, connection);

            if (paymentReleaseAllowed !== true) {
                throw new BadRequestError(
                    'Payment reconciliation is required before release.',
                );
            }

            assertNoCommercialConflict(
                await findCommercialInventoryConflict(
                    property.id,
                    reservation.property_unit_id,
                    connection,
                ),
            );

            let unit = null;

            if (reservation.property_unit_id !== null) {
                unit = requireRecord(
                    await lockReservationUnit(
                        property.id,
                        reservation.property_unit_id,
                        connection,
                    ),
                    'Property unit',
                );

                if (unit.status !== 'reserved') {
                    throw new BadRequestError(
                        'Unit reservation state is inconsistent.',
                    );
                }
            } else if (property.status !== 'reserved') {
                throw new BadRequestError(
                    'Property reservation state is inconsistent.',
                );
            }

            assertAffected(
                await releaseReservation({
                    reservationId: reservation.id,
                    rowVersion,
                    status: nextStatus,
                }, connection),
            );

            /*
             * Do not release inventory if another
             * reservation still claims the same target.
             */
            if (
                await findConflictingReservation(
                    property.id,
                    reservation.property_unit_id,
                    connection,
                )
            ) {
                throw new Error(
                    'Conflicting reservation prevents inventory release.',
                );
            }

            if (unit) {
                assertAffected(
                    await transitionUnitInventory({
                        propertyId: property.id,
                        unitId: unit.id,
                        rowVersion: unit.row_version,
                        previousStatus: 'reserved',
                        nextStatus: 'active',
                    }, connection),
                );
            } else {
                await transitionPropertyInventory({
                    propertyId: property.id,
                    previousStatus: 'reserved',
                    nextStatus: 'available',
                    administratorId:
                        actorType === 'admin'
                            ? actorId
                            : null,
                    reason: nextStatus === 'expired'
                        ? 'Reservation expired.'
                        : 'Reservation cancelled.',
                }, connection);
            }

            await audit({
                authorizationContext: context,
                actorType,
                actorId,
                action: nextStatus === 'expired'
                    ? 'expire'
                    : 'cancel',
                reservationId,
                previousStatus: reservation.status,
                nextStatus,
                reason,
            }, connection);

            const releasedReservation = requireRecord(
                await findReservation(
                    reservationId,
                    clientId,
                    connection,
                ),
                'Reservation',
            );

            await publishBusinessNotification({
                eventName:
                    BUSINESS_NOTIFICATION_EVENTS.PROPERTY_RESERVATION_UPDATED,

                clientId: reservation.client_id,
                subjectPublicId: reservationId,
                occurrence: `release-${nextStatus}`,
            }, connection);

            return releasedReservation;
        }, TRANSACTION_OPTIONS);
    }

    return Object.freeze({
        acceptOffer,

        async listForClient(context, query = {}) {
            const clientId = await resolveClient(context);

            return listReservations(
                clientId,
                validateOfferPagination(query),
            );
        },

        async getForClient(context, reservationId) {
            const clientId = await resolveClient(context);

            return requireRecord(
                await findReservation(
                    normalizePublicId(reservationId),
                    clientId,
                ),
                'Reservation',
            );
        },

        async cancelForClient(
            context,
            reservationId,
            body,
        ) {
            const clientId = await resolveClient(context);

            const input =
                validateReservationCancellation(body);

            return release({
                context,
                actorType: 'client',
                actorId: clientId,
                reservationId:
                    normalizePublicId(reservationId),
                clientId,
                rowVersion: input.rowVersion,
                reason: input.reason,
                nextStatus: 'cancelled',
            });
        },

        async listForAdministrator(
            context,
            query = {},
        ) {
            await resolveAdministrator(
                context,
                COMMERCIAL_PERMISSIONS.READ,
            );

            return listReservations(
                null,
                validateOfferPagination(query),
            );
        },

        async getForAdministrator(
            context,
            reservationId,
        ) {
            await resolveAdministrator(
                context,
                COMMERCIAL_PERMISSIONS.READ,
            );

            return requireRecord(
                await findReservation(
                    normalizePublicId(reservationId),
                    null,
                ),
                'Reservation',
            );
        },

        async cancelForAdministrator(
            context,
            reservationId,
            body,
        ) {
            const administratorId =
                await resolveAdministrator(
                    context,
                    COMMERCIAL_PERMISSIONS.UPDATE,
                );

            const input =
                validateReservationCancellation(body);

            return release({
                context,
                actorType: 'admin',
                actorId: administratorId,
                reservationId:
                    normalizePublicId(reservationId),
                clientId: null,
                rowVersion: input.rowVersion,
                reason: input.reason,
                nextStatus: 'cancelled',
            });
        },

        async expireBatch(context, limit = 25) {
            const authorized =
                await authorizeExpirationWorker(context);

            if (authorized !== true) {
                throw new BadRequestError(
                    'Trusted expiration worker required.',
                );
            }

            const candidates =
                await listExpiredReservationCandidates(
                    validateExpirationBatchSize(limit),
                );

            const results = {
                scanned: candidates.length,
                expired: 0,
                deferred: 0,
                failures: [],
            };

            /*
             * Each candidate uses its own transaction.
             * A failed reservation does not roll back
             * other successfully expired reservations.
             */
            for (const candidate of candidates) {
                try {
                    await release({
                        context,
                        actorType: 'system',
                        actorId: null,
                        reservationId: candidate.publicId,
                        clientId: null,
                        rowVersion: candidate.rowVersion,
                        reason: 'Reservation expired.',
                        nextStatus: 'expired',
                    });

                    results.expired++;
                } catch {
                    results.deferred++;

                    results.failures.push({
                        reservationId: candidate.publicId,
                        code: 'RELEASE_RECONCILIATION_REQUIRED',
                    });
                }
            }

            return Object.freeze(results);
        },
    });
}

export const RESERVATION_CAPABILITIES = Object.freeze({
    originalOfferAcceptance: true,
    negotiatedOfferAcceptance: true,
    propertyReservation: true,
    unitReservation: true,
    propertyFirstLocking: true,
    conflictingReservationProtection: true,
    commercialConflictProtection: true,
    immutableTermsPersistenceRequired: true,
    competingOfferReconciliationRequired: true,
    paymentReleaseAuthorizationRequired: true,
    customerReservationListing: true,
    customerCancellation: true,
    administratorReservationManagement: true,
    expirationBatchProcessing: true,
    transactionalInventoryRelease: true,
    transactionalAuditRequired: true,
    paymentCollection: false,
    refundExecution: false,
    schedulerRegistration: false,
    activationReady: false,
});
