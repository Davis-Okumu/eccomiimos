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
    assertOfferTransition,
    isOpenOffer,
} from './commercial.policy.js';

import {
    validateOfferSubmission,
    validateOfferWithdrawal,
    validateAdministratorOfferMutation,
    validateOfferPagination,
} from './offer.validation.js';

import {
    lockOfferProperty,
    lockOfferUnit,
    lockOfferClient,
    countPropertyUnits,
    findOpenClientOffer,
    insertOffer,
    findClientOffer,
    listClientOffers,
    findAdministratorOffer,
    listAdministratorOffers,
    lockOffer,
    withdrawClientOffer,
    updateAdministratorOffer,
    expireOffersForProperty,
} from './offer.repository.js';

const TRANSACTION_OPTIONS = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

function assertFunction(value, name) {
    if (typeof value !== 'function') {
        throw new TypeError(`${name} is required.`);
    }
}

function requireOffer(offer) {
    if (!offer) {
        throw new NotFoundError('Offer not found.');
    }

    return offer;
}

function assertMutationVersion(offer, version) {
    if (String(offer.row_version) !== version) {
        throw new BadRequestError(
            'Offer has changed. Refresh and try again.',
        );
    }

    if (
        Number(offer.is_expired) === 1 ||
        !isOpenOffer(offer.status)
    ) {
        throw new BadRequestError(
            'Offer is no longer open.',
        );
    }
}

function assertMutationResult(result) {
    if (!result || result.affectedRows !== 1) {
        throw new BadRequestError(
            'Offer changed or expired during the operation.',
        );
    }
}

function assertPropertyEligibility(property, input) {
    if (
        !property ||
        property.status !== 'available' ||
        property.visibility !== 'public' ||
        property.archived_at !== null ||
        Number(property.is_published) !== 1
    ) {
        throw new NotFoundError(
            'Available property not found.',
        );
    }

    if (property.currency !== input.currency) {
        throw new BadRequestError(
            'Offer currency must match property currency.',
        );
    }
}

function assertOfferPricing(property, unit, input) {
    const amount = moneyUnits(input.amount);

    const askingPrice = unit
        ? unit.price
        : property.asking_price;

    if (
        property.minimum_price !== null &&
        amount < moneyUnits(property.minimum_price)
    ) {
        throw new BadRequestError(
            'Offer does not satisfy pricing requirements.',
        );
    }

    if (
        Number(property.is_negotiable) !== 1 &&
        askingPrice !== null &&
        amount !== moneyUnits(askingPrice)
    ) {
        throw new BadRequestError(
            'Offer must match the listed price.',
        );
    }
}

async function confirmAudit(
    recordOfferAudit,
    event,
    connection,
) {
    const result = await recordOfferAudit(
        Object.freeze(event),
        connection,
    );

    if (!result || result.affectedRows !== 1) {
        throw new Error(
            'Transactional offer audit was not confirmed.',
        );
    }
}

export function createClientOfferService({
    authorizeClient,
    recordOfferAudit,
} = {}) {
    assertFunction(
        authorizeClient,
        'Client authorization',
    );

    assertFunction(
        recordOfferAudit,
        'Transactional offer audit',
    );

    async function resolveClient(context) {
        const actor = await authorizeClient(context);

        return normalizeDatabaseId(actor?.clientId);
    }

    return Object.freeze({
        async submit(context, body) {
            const clientId = await resolveClient(context);
            const input = validateOfferSubmission(body);

            return withTransaction(async (connection) => {
                /*
                 * Property-first locking coordinates
                 * concurrent commercial operations.
                 */
                const property = await lockOfferProperty(
                    input.propertyId,
                    connection,
                );

                assertPropertyEligibility(property, input);

                const client = await lockOfferClient(
                    clientId,
                    connection,
                );

                if (!client) {
                    throw new NotFoundError(
                        'Client account not found.',
                    );
                }

                let unit = null;

                if (input.unitId !== null) {
                    unit = await lockOfferUnit(
                        property.id,
                        input.unitId,
                        connection,
                    );

                    if (
                        !unit ||
                        unit.status !== 'active' ||
                        Number(unit.is_available) !== 1 ||
                        unit.currency !== input.currency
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
                            'Select a property unit.',
                        );
                    }
                }

                assertOfferPricing(
                    property,
                    unit,
                    input,
                );

                await expireOffersForProperty(
                    property.id,
                    connection,
                );

                const duplicate = await findOpenClientOffer(
                    property.id,
                    unit?.id ?? null,
                    clientId,
                    connection,
                );

                if (duplicate) {
                    throw new BadRequestError(
                        'An open offer already exists.',
                    );
                }

                const publicId = await insertOffer({
                    propertyId: property.id,
                    unitId: unit?.id ?? null,
                    clientId,
                    amount: input.amount,
                    currency: input.currency,
                    message: input.message,
                }, connection);

                await confirmAudit(
                    recordOfferAudit,
                    {
                        authorizationContext: context,
                        actorType: 'client',
                        actorId: clientId,
                        action: 'submit',
                        offerId: publicId,
                        previousStatus: null,
                        nextStatus: 'pending',
                    },
                    connection,
                );

                return requireOffer(
                    await findClientOffer(
                        publicId,
                        clientId,
                        connection,
                    ),
                );
            }, TRANSACTION_OPTIONS);
        },

        async list(context, query = {}) {
            const clientId = await resolveClient(context);

            return listClientOffers(
                clientId,
                validateOfferPagination(query),
            );
        },

        async get(context, publicId) {
            const clientId = await resolveClient(context);

            return requireOffer(
                await findClientOffer(
                    normalizePublicId(publicId),
                    clientId,
                ),
            );
        },

        async withdraw(context, publicId, body) {
            const clientId = await resolveClient(context);
            const offerId = normalizePublicId(publicId);
            const input = validateOfferWithdrawal(body);

            return withTransaction(async (connection) => {
                const offer = requireOffer(
                    await lockOffer(
                        offerId,
                        clientId,
                        connection,
                    ),
                );

                assertMutationVersion(
                    offer,
                    input.rowVersion,
                );

                assertOfferTransition(
                    offer.status,
                    'withdrawn',
                    'client',
                );

                const result = await withdrawClientOffer(
                    offer.id,
                    clientId,
                    input.rowVersion,
                    connection,
                );

                assertMutationResult(result);

                await confirmAudit(
                    recordOfferAudit,
                    {
                        authorizationContext: context,
                        actorType: 'client',
                        actorId: clientId,
                        action: 'withdraw',
                        offerId,
                        previousStatus: offer.status,
                        nextStatus: 'withdrawn',
                    },
                    connection,
                );

                return requireOffer(
                    await findClientOffer(
                        offerId,
                        clientId,
                        connection,
                    ),
                );
            }, TRANSACTION_OPTIONS);
        },
    });
}

export function createAdministratorOfferService({
    authorizeAdministrator,
    recordOfferAudit,
} = {}) {
    assertFunction(
        authorizeAdministrator,
        'Administrator authorization',
    );

    assertFunction(
        recordOfferAudit,
        'Transactional offer audit',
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

    return Object.freeze({
        async list(context, query = {}) {
            await resolveAdministrator(
                context,
                COMMERCIAL_PERMISSIONS.READ,
            );

            return listAdministratorOffers(
                validateOfferPagination(query),
            );
        },

        async get(context, publicId) {
            await resolveAdministrator(
                context,
                COMMERCIAL_PERMISSIONS.READ,
            );

            return requireOffer(
                await findAdministratorOffer(
                    normalizePublicId(publicId),
                ),
            );
        },

        async review(context, publicId, body) {
            const administratorId =
                await resolveAdministrator(
                    context,
                    COMMERCIAL_PERMISSIONS.UPDATE,
                );

            const offerId = normalizePublicId(publicId);

            const input =
                validateAdministratorOfferMutation(body);

            return withTransaction(async (connection) => {
                const offer = requireOffer(
                    await lockOffer(
                        offerId,
                        null,
                        connection,
                    ),
                );

                assertMutationVersion(
                    offer,
                    input.rowVersion,
                );

                assertOfferTransition(
                    offer.status,
                    input.status,
                    'admin',
                );

                const result =
                    await updateAdministratorOffer({
                        offerId: offer.id,
                        administratorId,
                        rowVersion: input.rowVersion,
                        previousStatus: offer.status,
                        status: input.status,
                        internalNotes: input.internalNotes,
                    }, connection);

                assertMutationResult(result);

                await confirmAudit(
                    recordOfferAudit,
                    {
                        authorizationContext: context,
                        actorType: 'admin',
                        actorId: administratorId,
                        action: input.status === 'rejected'
                            ? 'reject'
                            : 'review',
                        offerId,
                        previousStatus: offer.status,
                        nextStatus: input.status,
                    },
                    connection,
                );

                await publishBusinessNotification({
                    eventName:
                        BUSINESS_NOTIFICATION_EVENTS.PROPERTY_OFFER_UPDATED,

                    clientId: offer.client_id,
                    subjectPublicId: offerId,

                    occurrence: `review-${(
                        BigInt(input.rowVersion) + 1n
                    ).toString()}`,
                }, connection);

                return requireOffer(
                    await findAdministratorOffer(
                        offerId,
                        connection,
                    ),
                );
            }, TRANSACTION_OPTIONS);
        },
    });
}

export const OFFER_SERVICE_CAPABILITIES = Object.freeze({
    customerSubmission: true,
    customerOwnershipEnforcement: true,
    customerWithdrawal: true,
    administratorReview: true,
    administratorRejection: true,
    duplicateOfferProtection: true,
    optimisticConcurrency: true,
    transactionalAuditRequired: true,
    counterOffers: false,
    offerAcceptance: false,
    reservationCreation: false,
    activationReady: false,
});
