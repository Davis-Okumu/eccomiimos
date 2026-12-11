import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    normalizeDatabaseId,
    normalizeCurrency,
    moneyUnits,
} from './commercial.policy.js';

import {
    assertCommercialTransaction,
} from './commercial.transaction.js';

import {
    assertSaleInventory,
    assertInstallmentTotal,
} from './sale.policy.js';

function requireApproval(value) {
    if (value !== true) {
        throw new AuthorizationError();
    }

    return true;
}

function assertSameId(left, right) {
    requireApproval(
        normalizeDatabaseId(left) ===
        normalizeDatabaseId(right),
    );
}

function assertPendingSale(input) {
    const {
        property,
        sale,
        reservation,
        unit,
    } = input;

    requireApproval(
        Boolean(
            property &&
            sale &&
            reservation &&
            property.archived_at === null &&
            property.listing_type === 'sale' &&
            sale.transaction_type === 'sale' &&
            sale.status === 'pending' &&
            reservation.status === 'converted',
        ),
    );

    assertSameId(
        property.id,
        sale.property_id,
    );

    assertSameId(
        reservation.id,
        sale.reservation_id,
    );

    assertSameId(
        reservation.property_id,
        property.id,
    );

    assertSameId(
        reservation.client_id,
        sale.client_id,
    );

    requireApproval(
        normalizeCurrency(property.currency) ===
        normalizeCurrency(sale.currency) &&
        normalizeCurrency(reservation.currency) ===
        normalizeCurrency(sale.currency),
    );

    if (sale.property_unit_id === null) {
        requireApproval(
            reservation.property_unit_id === null &&
            unit === null &&
            property.status === 'reserved',
        );
    } else {
        requireApproval(
            Boolean(unit) &&
            property.status === 'available' &&
            unit.status === 'reserved',
        );

        assertSameId(
            sale.property_unit_id,
            reservation.property_unit_id,
        );

        assertSameId(
            unit.id,
            sale.property_unit_id,
        );
    }

    requireApproval(
        moneyUnits(sale.total_amount) > 0n,
    );
}

/*
 * The injected evidence verifiers are mandatory.
 *
 * They must inspect authoritative persisted evidence
 * using the originating transaction.
 *
 * This module does not manufacture legal approval,
 * external financial clearance or title evidence.
 */
export function createSaleClearanceAdapters({
    verifyConversionEvidence,
    verifyLegalCompletionEvidence,
    verifyExternalFinancialEvidence,
    verifyOwnershipTransferEvidence,
} = {}) {
    const dependencies = {
        verifyConversionEvidence,
        verifyLegalCompletionEvidence,
        verifyExternalFinancialEvidence,
        verifyOwnershipTransferEvidence,
    };

    for (
        const [name, dependency]
        of Object.entries(dependencies)
    ) {
        if (typeof dependency !== 'function') {
            throw new TypeError(
                `${name} is required.`,
            );
        }
    }

    async function assertSaleConversionEligibility(
        input,
        connection,
    ) {
        assertCommercialTransaction(connection);

        const {
            property,
            reservation,
            terms,
            unit,
            installments,
        } = input;

        requireApproval(
            Boolean(
                input.authorizationContext &&
                property &&
                reservation &&
                terms &&
                reservation.status === 'confirmed' &&
                reservation.released_at === null &&
                Number(reservation.is_expired) === 0,
            ),
        );

        normalizeDatabaseId(
            input.administratorId,
        );

        assertSameId(
            reservation.id,
            terms.reservation_id,
        );

        assertSameId(
            reservation.offer_id,
            terms.offer_id,
        );

        requireApproval(
            normalizeCurrency(terms.currency) ===
            normalizeCurrency(reservation.currency),
        );

        const agreed =
            moneyUnits(terms.agreed_amount);

        const deposit =
            moneyUnits(terms.required_deposit);

        requireApproval(
            agreed > 0n &&
            deposit >= 0n &&
            deposit <= agreed &&
            deposit ===
                moneyUnits(
                    reservation.deposit_amount,
                ),
        );

        assertSaleInventory(
            property,
            reservation,
            unit,
        );

        assertInstallmentTotal(
            installments,
            terms.agreed_amount,
        );

        return requireApproval(
            await verifyConversionEvidence(
                input,
                connection,
            ),
        );
    }

    async function assertLegalCompletionReadiness(
        input,
        connection,
    ) {
        assertCommercialTransaction(connection);

        assertPendingSale(input);

        requireApproval(
            Boolean(
                input.authorizationContext &&
                input.financialSummary,
            ),
        );

        normalizeDatabaseId(
            input.administratorId,
        );

        requireApproval(
            moneyUnits(
                input.financialSummary.paidAmount,
            ) === moneyUnits(
                input.sale.total_amount,
            ),
        );

        return requireApproval(
            await verifyLegalCompletionEvidence(
                input,
                connection,
            ),
        );
    }

    async function assertExternalFinancialClearance(
        input,
        connection,
    ) {
        assertCommercialTransaction(connection);

        requireApproval(
            Boolean(
                input &&
                typeof input === 'object',
            ),
        );

        /*
         * Preserve the originating cancellation
         * evidence contract. The verifier must validate
         * its complete projection and persisted state.
         */
        return requireApproval(
            await verifyExternalFinancialEvidence(
                input,
                connection,
            ),
        );
    }

    async function assertOwnershipTransferEligibility(
        input,
        connection,
    ) {
        assertCommercialTransaction(connection);

        assertPendingSale(input);

        requireApproval(
            Boolean(input.authorizationContext),
        );

        normalizeDatabaseId(
            input.administratorId,
        );

        if (input.currentOwner !== null) {
            requireApproval(
                Boolean(input.currentOwner),
            );

            normalizeDatabaseId(
                input.currentOwner.new_owner_id,
            );
        }

        return requireApproval(
            await verifyOwnershipTransferEvidence(
                input,
                connection,
            ),
        );
    }

    return Object.freeze({
        assertSaleConversionEligibility,
        assertLegalCompletionReadiness,
        assertExternalFinancialClearance,
        assertOwnershipTransferEligibility,
    });
}

export const SALE_CLEARANCE_CAPABILITIES =
    Object.freeze({
        commercialTransactionRequired: true,
        reservationTermsValidation: true,
        exactDecimalValidation: true,
        inventoryRelationshipValidation: true,
        completionFinancialValidation: true,
        legalEvidenceVerifierRequired: true,
        externalFinancialVerifierRequired: true,
        ownershipEvidenceVerifierRequired: true,
        implicitLegalApproval: false,
        implicitOwnershipApproval: false,
        evidencePersistenceImplemented: false,
        activationReady: false,
    });
