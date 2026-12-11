import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
    normalizeCurrency,
    normalizeMoney,
    moneyUnits,
} from './commercial.policy.js';

import {
    COMMERCIAL_OPERATIONS as OP,
} from './commercial.permissions.js';

import {
    assertCommercialTransaction,
} from './commercial.transaction.js';

import {
    buildCommercialMutationIntent,
} from './commercial.intent.js';

import {
    hashCommercialMutationIntent,
} from './commercial.proof.policy.js';

import {
    COMMERCIAL_ACTIVATION_ENABLED,
} from './commercial.composition.js';

function requireApproval(result) {
    if (result !== true) {
        throw new AuthorizationError();
    }

    return true;
}

function assertSameId(left, right) {
    if (
        normalizeDatabaseId(left) !==
        normalizeDatabaseId(right)
    ) {
        throw new AuthorizationError();
    }
}

function assertSamePublicId(left, right) {
    if (
        normalizePublicId(left) !==
        normalizePublicId(right)
    ) {
        throw new AuthorizationError();
    }
}

function assertSameMoney(left, right) {
    if (
        moneyUnits(left) !== moneyUnits(right)
    ) {
        throw new AuthorizationError();
    }
}

function assertSameCurrency(left, right) {
    if (
        normalizeCurrency(left) !==
        normalizeCurrency(right)
    ) {
        throw new AuthorizationError();
    }
}

function assertEnabledTransaction(connection) {
    assertCommercialTransaction(connection);

    if (!COMMERCIAL_ACTIVATION_ENABLED) {
        throw new AuthorizationError();
    }
}

function assertReservationContext({
    property,
    reservation,
    terms,
}) {
    if (
        !property ||
        !reservation ||
        !terms ||
        property.archived_at !== null ||
        property.listing_type !== 'sale' ||
        reservation.status !== 'confirmed' ||
        reservation.released_at !== null ||
        Number(reservation.is_expired) !== 0
    ) {
        throw new AuthorizationError();
    }

    assertSameId(
        property.id,
        reservation.property_id,
    );

    assertSameId(
        reservation.id,
        terms.reservation_id,
    );

    assertSameId(
        reservation.offer_id,
        terms.offer_id,
    );

    assertSameCurrency(
        property.currency,
        reservation.currency,
    );

    assertSameCurrency(
        reservation.currency,
        terms.currency,
    );

    assertSameMoney(
        reservation.deposit_amount,
        terms.required_deposit,
    );

    const agreed = moneyUnits(
        terms.agreed_amount,
    );

    const deposit = moneyUnits(
        terms.required_deposit,
    );

    if (
        agreed <= 0n ||
        deposit < 0n ||
        deposit > agreed
    ) {
        throw new AuthorizationError();
    }
}

function assertConversionIntent(intent, terms) {
    if (
        !intent ||
        intent.operation !== OP.SALE_CREATE ||
        intent.schemaVersion !== '1'
    ) {
        throw new AuthorizationError();
    }

    const canonical =
        buildCommercialMutationIntent(
            OP.SALE_CREATE,
            {
                termsId: terms.public_id,
                agreedAmount: terms.agreed_amount,
                currency: terms.currency,
                installmentPlanHash:
                    intent.installmentPlanHash,
            },
        );

    if (
        hashCommercialMutationIntent(intent) !==
        hashCommercialMutationIntent(canonical)
    ) {
        throw new AuthorizationError();
    }

    return canonical;
}

function assertSaleRelationship({
    property,
    reservation,
    terms,
    sale,
    administratorId,
}) {
    if (
        !sale ||
        sale.status !== 'pending' ||
        sale.transaction_type !== 'sale'
    ) {
        throw new AuthorizationError();
    }

    assertSameId(
        sale.property_id,
        property.id,
    );

    assertSameId(
        sale.reservation_id,
        reservation.id,
    );

    assertSameId(
        sale.client_id,
        reservation.client_id,
    );

    assertSameId(
        sale.sales_admin_id,
        administratorId,
    );

    if (
        reservation.property_unit_id === null
    ) {
        if (sale.property_unit_id !== null) {
            throw new AuthorizationError();
        }
    } else {
        assertSameId(
            sale.property_unit_id,
            reservation.property_unit_id,
        );
    }

    assertSameMoney(
        sale.agreed_price,
        terms.agreed_amount,
    );

    assertSameMoney(
        sale.total_amount,
        terms.agreed_amount,
    );

    assertSameCurrency(
        sale.currency,
        terms.currency,
    );
}

/*
 * One adapter instance must be shared by the conversion
 * service and its initial deposit reconciliation adapter.
 *
 * Authority is held privately against the originating
 * transaction connection. It is never returned to HTTP
 * callers or accepted from request bodies.
 */
export function createSaleAuthorizationAdapters(
    security,
) {
    if (
        !security ||
        typeof security.authorizeResourceMutation
            !== 'function' ||
        typeof security.assertFreshOperationAuthorization
            !== 'function' ||
        typeof security.assertFinalizationAuthorization
            !== 'function'
    ) {
        throw new TypeError(
            'Composed commercial security required.',
        );
    }

    const conversionAuthorities = new WeakMap();

    async function assertSaleCreationAuthorization(
        input,
        connection,
    ) {
        assertEnabledTransaction(connection);

        if (
            !input ||
            input.operation !== OP.SALE_CREATE ||
            input.resource !== input.reservation ||
            conversionAuthorities.has(connection)
        ) {
            throw new AuthorizationError();
        }

        const {
            authorizationContext,
            administratorId,
            property,
            reservation,
            terms,
            proofToken,
            intent,
        } = input;

        assertReservationContext({
            property,
            reservation,
            terms,
        });

        const canonicalIntent =
            assertConversionIntent(
                intent,
                terms,
            );

        const actor =
            await security.assertFreshOperationAuthorization({
                authorizationContext,
                administratorId,
                operation: OP.SALE_CREATE,
            }, connection);

        assertSameId(
            actor.administratorId,
            administratorId,
        );

        requireApproval(
            await security.authorizeResourceMutation({
                authorizationContext,
                administratorId,
                operation: OP.SALE_CREATE,
                property,
                resource: reservation,
                proofToken,
                intent: canonicalIntent,
            }, connection),
        );

        conversionAuthorities.set(
            connection,
            Object.freeze({
                authorizationContext,

                administratorId:
                    normalizeDatabaseId(
                        administratorId,
                    ),

                propertyId:
                    normalizeDatabaseId(
                        property.id,
                    ),

                reservationId:
                    normalizeDatabaseId(
                        reservation.id,
                    ),

                reservationPublicId:
                    normalizePublicId(
                        reservation.public_id,
                    ),

                reservationVersion:
                    normalizeDatabaseId(
                        reservation.row_version,
                    ),

                termsId:
                    normalizePublicId(
                        terms.public_id,
                    ),

                agreedAmount:
                    normalizeMoney(
                        terms.agreed_amount,
                    ),

                requiredDeposit:
                    normalizeMoney(
                        terms.required_deposit,
                    ),

                currency:
                    normalizeCurrency(
                        terms.currency,
                    ),

                installmentPlanHash:
                    canonicalIntent.installmentPlanHash,
            }),
        );

        return true;
    }

    /*
     * Consume only the initial reconciliation authority.
     *
     * This is not a general-purpose deposit transfer
     * authorization and cannot authorize another sale.
     */
    async function consumeInitialDepositAuthority(
        input,
        connection,
    ) {
        assertEnabledTransaction(connection);

        const authority =
            conversionAuthorities.get(connection);

        if (
            !authority ||
            !input ||
            authority.authorizationContext !==
                input.authorizationContext
        ) {
            throw new AuthorizationError();
        }

        const {
            authorizationContext,
            administratorId,
            property,
            reservation,
            terms,
            sale,
            installmentPlanHash,
        } = input;

        assertReservationContext({
            property,
            reservation,
            terms,
        });

        assertSameId(
            authority.administratorId,
            administratorId,
        );

        assertSameId(
            authority.propertyId,
            property.id,
        );

        assertSameId(
            authority.reservationId,
            reservation.id,
        );

        assertSamePublicId(
            authority.reservationPublicId,
            reservation.public_id,
        );

        assertSameId(
            authority.reservationVersion,
            reservation.row_version,
        );

        assertSamePublicId(
            authority.termsId,
            terms.public_id,
        );

        assertSameMoney(
            authority.agreedAmount,
            terms.agreed_amount,
        );

        assertSameMoney(
            authority.requiredDeposit,
            terms.required_deposit,
        );

        assertSameCurrency(
            authority.currency,
            terms.currency,
        );

        if (
            installmentPlanHash !==
                authority.installmentPlanHash
        ) {
            throw new AuthorizationError();
        }

        assertSaleRelationship({
            property,
            reservation,
            terms,
            sale,
            administratorId,
        });

        /*
         * Initial conversion reconciliation still
         * requires the financial transfer permissions.
         */
        const actor =
            await security.assertFreshOperationAuthorization({
                authorizationContext,
                administratorId,
                operation: OP.DEPOSIT_TRANSFER,
            }, connection);

        assertSameId(
            actor.administratorId,
            administratorId,
        );

        if (
            conversionAuthorities.get(connection) !==
                authority
        ) {
            throw new AuthorizationError();
        }

        conversionAuthorities.delete(connection);

        return true;
    }

    async function assertFinalizationAuthorization(
        input,
        connection,
    ) {
        assertEnabledTransaction(connection);

        if (
            !input ||
            !input.property ||
            !input.sale ||
            !['complete', 'cancel'].includes(
                input.operation,
            )
        ) {
            throw new AuthorizationError();
        }

        const {
            authorizationContext,
            administratorId,
            property,
            sale,
            operation,
            proofToken,
            intent,
        } = input;

        assertSameId(
            property.id,
            sale.property_id,
        );

        if (
            sale.status !== 'pending' ||
            property.archived_at !== null
        ) {
            throw new AuthorizationError();
        }

        const canonicalOperation =
            operation === 'complete'
                ? OP.SALE_COMPLETE
                : OP.SALE_CANCEL;

        if (
            !intent ||
            intent.operation !== canonicalOperation ||
            intent.schemaVersion !== '1'
        ) {
            throw new AuthorizationError();
        }

        const canonicalIntent =
            buildCommercialMutationIntent(
                canonicalOperation,

                operation === 'complete'
                    ? {
                        settledAmount:
                            sale.total_amount,
                        currency:
                            sale.currency,
                    }
                    : {
                        reason: intent.reason,
                    },
            );

        if (
            hashCommercialMutationIntent(intent) !==
            hashCommercialMutationIntent(
                canonicalIntent,
            )
        ) {
            throw new AuthorizationError();
        }

        const actor =
            await security.assertFreshOperationAuthorization({
                authorizationContext,
                administratorId,
                operation: canonicalOperation,
            }, connection);

        assertSameId(
            actor.administratorId,
            administratorId,
        );

        return requireApproval(
            await security.assertFinalizationAuthorization({
                authorizationContext,
                administratorId,
                property,
                sale,
                operation,
                proofToken,
                intent: canonicalIntent,
            }, connection),
        );
    }

    /*
     * The composition must call this in a finally block
     * before the connection returns to the database pool.
     */
    function clearConversionAuthority(connection) {
        conversionAuthorities.delete(connection);
    }

    return Object.freeze({
        assertSaleCreationAuthorization,
        consumeInitialDepositAuthority,
        assertFinalizationAuthorization,
        clearConversionAuthority,
    });
}

export const SALE_AUTHORIZATION_CAPABILITIES =
    Object.freeze({
        sharedCommercialSecurity: true,
        originatingTransactionRequired: true,
        freshOperationPermissions: true,
        persistentSaleCreationProof: true,
        canonicalInstallmentPlanBinding: true,
        reservationVersionBinding: true,
        immutableTermsBinding: true,
        privateConversionAuthority: true,
        singleUseConversionAuthority: true,
        independentTransferPermissions: true,
        canonicalFinalizationProof: true,
        explicitAuthorityCleanup: true,
        implicitFinancialApproval: false,
        standaloneTransferApproval: false,
        serviceCompositionComplete: false,
        activationReady: false,
    });
