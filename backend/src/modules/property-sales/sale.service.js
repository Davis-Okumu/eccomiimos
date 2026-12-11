import {
    withCommercialTransaction,
    assertCommercialTransaction,
} from './commercial.transaction.js';

import {
    COMMERCIAL_OPERATIONS as OP,
} from './commercial.permissions.js';

import {
    buildCommercialMutationIntent,
} from './commercial.intent.js';

import {
    COMMERCIAL_ACTIVATION_ENABLED,
} from './commercial.composition.js';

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
} from './commercial.policy.js';

import {
    validateOfferPagination,
} from './offer.validation.js';

import {
    lockOfferProperty,
    lockOfferClient,
} from './offer.repository.js';

import {
    findReservationLocator,
    lockReservation,
    lockReservationUnit,
    findReservationConversion,
    findCommercialInventoryConflict,
} from './reservation.repository.js';

import {
    lockReservationTerms,
} from './reservation.terms.repository.js';

import {
    validateSaleConversion,
    assertInstallmentTotal,
    assertConvertibleReservation,
    assertSaleInventory,
    hashSaleInstallmentPlan,
    SALE_LIMITS,
} from './sale.policy.js';

import {
    insertSale,
    insertSaleInstallments,
    markReservationConverted,
    findSale,
    listSales,
    listSaleInstallments,
} from './sale.repository.js';


function requireRecord(value, name) {
    if (!value) {
        throw new NotFoundError(`${name} not found.`);
    }

    return value;
}

export function createSaleService({
    authorizeAdministrator,
    authorizeClient,
    assertSaleConversionEligibility,
    assertSaleCreationAuthorization,
    reconcileReservationDeposit,
    clearConversionAuthority,
    recordSaleAudit,
    withClearanceActor,
} = {}) {
    const dependencies = {
        authorizeAdministrator,
        authorizeClient,
        assertSaleConversionEligibility,
        assertSaleCreationAuthorization,
        reconcileReservationDeposit,
        clearConversionAuthority,
        recordSaleAudit,
        withClearanceActor,
    };

    for (const [name, value] of Object.entries(dependencies)) {
        if (typeof value !== 'function') {
            throw new TypeError(`${name} is required.`);
        }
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

    async function resolveClient(context) {
        const actor = await authorizeClient(context);

        return normalizeDatabaseId(actor?.clientId);
    }

    async function readDetails(publicId, clientId) {
        return withTransaction(async (connection) => {
            const sale = requireRecord(
                await findSale(
                    publicId,
                    clientId,
                    connection,
                ),
                'Sale',
            );

            const installments =
                await listSaleInstallments(
                    publicId,
                    clientId,
                    connection,
                );

            if (
                installments.length >
                    SALE_LIMITS.maximumInstallments
            ) {
                throw new Error(
                    'Invalid installment inventory.',
                );
            }

            return Object.freeze({
                ...sale,
                installments,
            });
        }, {
            isolationLevel:
                TRANSACTION_ISOLATION_LEVELS.REPEATABLE_READ,
        });
    }

    async function convertReservation(
        context,
        reservationPublicId,
        body,
    ) {
        const administratorId =
            await resolveAdministrator(
                context,
                COMMERCIAL_PERMISSIONS.UPDATE,
            );

        const publicId =
            normalizePublicId(reservationPublicId);

        const input =
            validateSaleConversion(body);

        if (!COMMERCIAL_ACTIVATION_ENABLED) {
            throw new BadRequestError(
                'Commercial sale conversion is disabled.',
            );
        }

        return withCommercialTransaction(async (connection) => {
            assertCommercialTransaction(connection);

            return withClearanceActor({
                authorizationContext: context,
                administratorId,
                operation: OP.SALE_CREATE,
            }, connection, async () => {

            try {
                const locator = requireRecord(
                    await findReservationLocator(
                        publicId,
                        null,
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
                        publicId,
                        property.id,
                        null,
                        connection,
                    ),
                    'Reservation',
                );

                const terms = requireRecord(
                    await lockReservationTerms(
                        reservation.id,
                        connection,
                    ),
                    'Reservation terms',
                );

                assertConvertibleReservation(
                    reservation,
                    terms,
                    input.reservationRowVersion,
                );

                assertInstallmentTotal(
                    input.installments,
                    terms.agreed_amount,
                );

                requireRecord(
                    await lockOfferClient(
                        reservation.client_id,
                        connection,
                    ),
                    'Client',
                );

                const unit =
                    reservation.property_unit_id === null
                        ? null
                        : requireRecord(
                            await lockReservationUnit(
                                property.id,
                                reservation.property_unit_id,
                                connection,
                            ),
                            'Property unit',
                        );

                assertSaleInventory(
                    property,
                    reservation,
                    unit,
                );

                if (
                    await findReservationConversion(
                        reservation.id,
                        connection,
                    )
                ) {
                    throw new BadRequestError(
                        'Reservation has already been converted.',
                    );
                }

                const conflict =
                    await findCommercialInventoryConflict(
                        property.id,
                        reservation.property_unit_id,
                        connection,
                    );

                if (
                    !conflict ||
                    Number(conflict.has_sale) !== 0 ||
                    Number(conflict.has_lease) !== 0
                ) {
                    throw new BadRequestError(
                        'Conflicting commercial inventory.',
                    );
                }

                const eligible =
                    await assertSaleConversionEligibility({
                        authorizationContext: context,
                        administratorId,
                        property,
                        reservation,
                        terms,
                        unit,
                        installments: input.installments,
                    }, connection);

                if (eligible !== true) {
                    throw new BadRequestError(
                        'Sale conversion eligibility not confirmed.',
                    );
                }

                const intent = buildCommercialMutationIntent(
                    OP.SALE_CREATE,
                    {
                        termsId: terms.public_id,
                        agreedAmount: terms.agreed_amount,
                        currency: terms.currency,
                        installmentPlanHash:
                            hashSaleInstallmentPlan(
                                input.installments,
                            ),
                    },
                );

                const authorized =
                    await assertSaleCreationAuthorization({
                        authorizationContext: context,
                        administratorId,
                        operation: OP.SALE_CREATE,
                        property,
                        resource: reservation,
                        reservation,
                        terms,
                        proofToken: input.proofToken,
                        intent,
                    }, connection);

                if (authorized !== true) {
                    throw new BadRequestError(
                        'Sale creation authorization required.',
                    );
                }

                const sale = await insertSale({
                    propertyId: property.id,
                    unitId: reservation.property_unit_id,
                    clientId: reservation.client_id,
                    reservationId: reservation.id,
                    administratorId,
                    agreedAmount: terms.agreed_amount,
                    currency: terms.currency,
                }, connection);

                await insertSaleInstallments(
                    sale.id,
                    input.installments,
                    connection,
                );

                /*
                 * Deposit amounts are not payment evidence.
                 * The adapter must reconcile verified payments
                 * and their installment allocations atomically.
                 */
                const reconciled =
                    await reconcileReservationDeposit({
                        authorizationContext: context,
                        administratorId,
                        property,
                        reservation,
                        terms,
                        saleId: sale.id,
                        salePublicId: sale.public_id,
                        installments: input.installments,
                        installmentPlanHash:
                            intent.installmentPlanHash,
                    }, connection);

                if (reconciled !== true) {
                    throw new BadRequestError(
                        'Reservation payment reconciliation required.',
                    );
                }

                const converted =
                    await markReservationConverted({
                        reservationId: reservation.id,
                        rowVersion:
                            input.reservationRowVersion,
                    }, connection);

                if (converted.affectedRows !== 1) {
                    throw new BadRequestError(
                        'Reservation changed during conversion.',
                    );
                }

                const audit = await recordSaleAudit({
                    authorizationContext: context,
                    actorType: 'admin',
                    actorId: administratorId,
                    action: 'create',
                    saleId: sale.public_id,
                    reservationId: publicId,
                    previousStatus: null,
                    nextStatus: 'pending',
                    operationCode: 'RESERVATION_CONVERSION',
                }, connection);

                if (!audit || audit.affectedRows !== 1) {
                    throw new Error(
                        'Sale audit persistence not confirmed.',
                    );
                }

                const result = requireRecord(
                    await findSale(
                        sale.public_id,
                        null,
                        connection,
                    ),
                    'Sale',
                );

                const installments =
                    await listSaleInstallments(
                        sale.public_id,
                        null,
                        connection,
                    );

                return Object.freeze({
                    ...result,
                    installments,
                });
            } finally {
                clearConversionAuthority(connection);
            }

            });
        });
    }

    return Object.freeze({
        convertReservation,

        async listForClient(context, query = {}) {
            const clientId =
                await resolveClient(context);

            return listSales(
                clientId,
                validateOfferPagination(query),
            );
        },

        async getForClient(context, saleId) {
            const clientId =
                await resolveClient(context);

            return readDetails(
                normalizePublicId(saleId),
                clientId,
            );
        },

        async listForAdministrator(
            context,
            query = {},
        ) {
            await resolveAdministrator(
                context,
                COMMERCIAL_PERMISSIONS.READ,
            );

            return listSales(
                null,
                validateOfferPagination(query),
            );
        },

        async getForAdministrator(
            context,
            saleId,
        ) {
            await resolveAdministrator(
                context,
                COMMERCIAL_PERMISSIONS.READ,
            );

            return readDetails(
                normalizePublicId(saleId),
                null,
            );
        },
    });
}

export const SALE_CAPABILITIES = Object.freeze({
    immutableReservationTerms: true,
    reservationConversion: true,
    duplicateConversionProtection: true,
    installmentScheduleCreation: true,
    exactDecimalScheduleValidation: true,
    customerSaleListing: true,
    customerSaleDetails: true,
    administratorSaleListing: true,
    administratorSaleDetails: true,
    outstandingInstallmentProjection: true,
    overdueInstallmentProjection: true,
    transactionalAuditRequired: true,
    verifiedDepositReconciliationRequired: true,
    automaticPaymentCollection: false,
    saleCompletion: false,
    ownershipTransfer: false,
    activationReady: false,
});
