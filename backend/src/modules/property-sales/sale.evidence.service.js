import {
    COMMERCIAL_OPERATIONS as OP,
} from './commercial.permissions.js';

import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    normalizeDatabaseId,
    moneyUnits,
} from './commercial.policy.js';

import {
    assertCommercialTransaction,
} from './commercial.transaction.js';

import {
    CLEARANCE_TYPE,
    normalizeClearanceTarget,
    assertClearanceEvidenceBinding,
} from './sale.evidence.policy.js';

import {
    lockCurrentClearanceEvidence,
} from './sale.evidence.repository.js';

function requireCondition(condition) {
    if (!condition) {
        throw new AuthorizationError();
    }
}

function sameId(left, right) {
    return normalizeDatabaseId(left) ===
        normalizeDatabaseId(right);
}

function buildReservationTarget(input) {
    const { property, reservation } = input;

    requireCondition(
        Boolean(property && reservation) &&
        sameId(
            property.id,
            reservation.property_id,
        ),
    );

    return normalizeClearanceTarget({
        type:
            CLEARANCE_TYPE.RESERVATION_CONVERSION,

        propertyId:
            property.id,

        reservationId:
            reservation.id,

        resourceRowVersion:
            reservation.row_version,
    });
}

function buildSaleTarget(input, type) {
    const { sale, property } = input;

    requireCondition(
        Boolean(sale) &&
        sale.status === 'pending',
    );

    if (property) {
        requireCondition(
            sameId(
                property.id,
                sale.property_id,
            ),
        );
    }

    return normalizeClearanceTarget({
        type,

        propertyId:
            sale.property_id,

        saleId:
            sale.id,

        resourceRowVersion:
            sale.row_version,
    });
}

/*
 * Evidence records are not proof of legal authenticity
 * merely because they exist in the database.
 *
 * A trusted document/reconciliation verifier must
 * validate their source, digest and current validity.
 */
export function createPersistedSaleEvidenceVerifiers({
    verifyAuthoritativeEvidence,
    resolveExecutingAdministrator,
} = {}) {
    if (
        typeof verifyAuthoritativeEvidence !==
            'function' ||
        typeof resolveExecutingAdministrator !==
            'function'
    ) {
        throw new TypeError(
            'Authoritative evidence dependencies required.',
        );
    }

    async function verify(
        target,
        input,
        connection,
    ) {
        assertCommercialTransaction(connection);

        const administratorId =
            normalizeDatabaseId(
                await resolveExecutingAdministrator(
                    {
                        ...input,

                        operation:
                            target.type ===
                                CLEARANCE_TYPE.RESERVATION_CONVERSION
                                ? OP.SALE_CREATE
                                : target.type ===
                                    CLEARANCE_TYPE.FINANCIAL_CANCELLATION
                                    ? OP.SALE_CANCEL
                                    : OP.SALE_COMPLETE,
                    },
                    connection,
                ),
            );

        if (input.administratorId != null) {
            requireCondition(
                sameId(
                    input.administratorId,
                    administratorId,
                ),
            );
        }

        const records =
            await lockCurrentClearanceEvidence(
                target,
                connection,
            );

        /*
         * Reject missing or ambiguous current approval.
         * Administrative management must revoke an old
         * approval before replacing it.
         */
        requireCondition(records.length === 1);

        const evidence = records[0];

        assertClearanceEvidenceBinding(
            evidence,
            target,
            administratorId,
        );

        requireCondition(
            await verifyAuthoritativeEvidence(
                Object.freeze({
                    evidence: Object.freeze({
                        ...evidence,
                    }),

                    target,

                    administratorId,

                    commercialContext: input,
                }),
                connection,
            ) === true,
        );

        return true;
    }

    async function verifyConversionEvidence(
        input,
        connection,
    ) {
        assertCommercialTransaction(connection);

        requireCondition(
            input?.reservation?.status ===
                'confirmed',
        );

        return verify(
            buildReservationTarget(input),
            input,
            connection,
        );
    }

    async function verifyLegalCompletionEvidence(
        input,
        connection,
    ) {
        assertCommercialTransaction(connection);

        requireCondition(
            Boolean(input?.financialSummary) &&
            moneyUnits(
                input.financialSummary.paidAmount,
            ) === moneyUnits(
                input.sale.total_amount,
            ),
        );

        return verify(
            buildSaleTarget(
                input,
                CLEARANCE_TYPE.LEGAL_COMPLETION,
            ),
            input,
            connection,
        );
    }

    async function verifyExternalFinancialEvidence(
        input,
        connection,
    ) {
        assertCommercialTransaction(connection);

        requireCondition(
            Boolean(input?.sale) &&
            Array.isArray(input.installments) &&
            Array.isArray(input.allocations) &&
            Array.isArray(input.paymentIds),
        );

        for (const allocation of input.allocations) {
            requireCondition(
                allocation.reversed_at !== null,
            );
        }

        for (const installment of input.installments) {
            requireCondition(
                moneyUnits(
                    installment.paid_amount,
                ) === 0n,
            );
        }

        return verify(
            buildSaleTarget(
                input,
                CLEARANCE_TYPE.FINANCIAL_CANCELLATION,
            ),
            input,
            connection,
        );
    }

    async function verifyOwnershipTransferEvidence(
        input,
        connection,
    ) {
        assertCommercialTransaction(connection);

        requireCondition(
            Boolean(
                input?.sale &&
                input?.reservation &&
                input?.property,
            ),
        );

        requireCondition(
            sameId(
                input.sale.client_id,
                input.reservation.client_id,
            ),
        );

        if (input.currentOwner !== null) {
            requireCondition(
                Boolean(input.currentOwner),
            );

            normalizeDatabaseId(
                input.currentOwner.new_owner_id,
            );
        }

        return verify(
            buildSaleTarget(
                input,
                CLEARANCE_TYPE.OWNERSHIP_TRANSFER,
            ),
            input,
            connection,
        );
    }

    return Object.freeze({
        verifyConversionEvidence,
        verifyLegalCompletionEvidence,
        verifyExternalFinancialEvidence,
        verifyOwnershipTransferEvidence,
    });
}

export const SALE_EVIDENCE_SERVICE_CAPABILITIES =
    Object.freeze({
        persistedClearanceLookup: true,
        resourceVersionBinding: true,
        expiredEvidenceRejected: true,
        revokedEvidenceRejected: true,
        ambiguousEvidenceRejected: true,
        independentApproverRequired: true,
        authoritativeSourceVerificationRequired: true,
        cancellationBalanceValidation: true,
        ownershipRelationshipValidation: true,
        automaticApproval: false,
        automaticTitleTransfer: false,
        activationReady: false,
    });
