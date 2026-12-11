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
} from './commercial.policy.js';

import {
    lockOfferProperty,
} from './offer.repository.js';

import {
    lockDepositPaymentById,
    lockPaymentAllocations,
    lockPaymentRefunds,
} from './reservation.deposit.repository.js';

import {
    assertVerifiedDepositPayment,
    calculatePaymentAllocationBalance,
    formatDepositMoney,
} from './reservation.deposit.policy.js';

import {
    assertInstallmentEvidence,
    summarizeSaleInstallments,
} from './installment.payment.policy.js';

import {
    findInstallmentSaleLocator,
    lockInstallmentSale,
    lockSaleInstallmentSchedule,
    lockSaleInstallmentEvidence,
    bumpInstallmentSaleVersion,
} from './installment.payment.repository.js';

import {
    validateFinancialReversal,
    calculateInstallmentReversal,
    assertRefundActivityResolved,
    assertCancellationFinanciallyClear,
} from './financial.reversal.policy.js';

import {
    findReversalAllocationLocator,
    lockReversalAllocation,
    reverseInstallmentAllocation,
    persistInstallmentReversal,
    listSaleFinancialPaymentIds,
    lockSaleAllocationHistory,
} from './financial.reversal.repository.js';



function requireRecord(record, label) {
    if (!record) {
        throw new NotFoundError(
            `${label} not found.`,
        );
    }

    return record;
}

function sameId(left, right) {
    return normalizeDatabaseId(left) ===
        normalizeDatabaseId(right);
}

function assertPendingSale(sale, expectedVersion) {
    if (
        sale.status !== 'pending' ||
        sale.transaction_type !== 'sale' ||
        sale.completed_at !== null ||
        sale.cancelled_at !== null ||
        !sameId(sale.row_version, expectedVersion)
    ) {
        throw new BadRequestError(
            'Sale cannot be financially modified.',
        );
    }
}

async function lockSaleContext(
    salePublicId,
    connection,
) {
    const locator = requireRecord(
        await findInstallmentSaleLocator(
            salePublicId,
            connection,
        ),
        'Sale',
    );

    const property = requireRecord(
        await lockOfferProperty(
            locator.property_public_id,
            connection,
        ),
        'Property',
    );

    const sale = requireRecord(
        await lockInstallmentSale(
            salePublicId,
            property.id,
            connection,
        ),
        'Sale',
    );

    if (!sameId(sale.id, locator.sale_id)) {
        throw new Error(
            'Sale locking context changed.',
        );
    }

    return { property, sale };
}

async function reconcileSchedule(
    sale,
    installments,
    connection,
) {
    const summary = summarizeSaleInstallments(
        sale,
        installments,
    );

    for (const installment of installments) {
        const evidence =
            await lockSaleInstallmentEvidence(
                installment.id,
                connection,
            );

        assertInstallmentEvidence(
            installment,
            evidence,
        );
    }

    return summary;
}

export function createFinancialReversalService({
    authorizeAdministrator,
    assertFinancialMutationAuthorization,
    assertReversalEligibility,
    recordFinancialReversalAudit,
} = {}) {
    for (const dependency of [
        authorizeAdministrator,
        assertFinancialMutationAuthorization,
        assertReversalEligibility,
        recordFinancialReversalAudit,
    ]) {
        if (typeof dependency !== 'function') {
            throw new TypeError(
                'Financial reversal dependencies required.',
            );
        }
    }

    async function reverseAllocation(
        authorizationContext,
        salePublicId,
        rawInput,
    ) {
        const input =
            validateFinancialReversal(rawInput);

        const publicId =
            normalizePublicId(salePublicId);

        const actor = await authorizeAdministrator(
            authorizationContext,
            COMMERCIAL_PERMISSIONS.UPDATE,
            { requiredScope: 'all' },
        );

        const administratorId =
            normalizeDatabaseId(
                actor.administratorId,
            );

        if (!COMMERCIAL_ACTIVATION_ENABLED) {
            throw new BadRequestError(
                'Commercial financial mutations are disabled.',
            );
        }

        return withCommercialTransaction(
            async connection => {
                assertCommercialTransaction(connection);
                const { property, sale } =
                    await lockSaleContext(
                        publicId,
                        connection,
                    );

                assertPendingSale(
                    sale,
                    input.saleRowVersion,
                );

                const installments =
                    await lockSaleInstallmentSchedule(
                        sale.id,
                        connection,
                    );

                summarizeSaleInstallments(
                    sale,
                    installments,
                );

                const locator = requireRecord(
                    await findReversalAllocationLocator(
                        input.allocationId,
                        sale.id,
                        connection,
                    ),
                    'Allocation',
                );

                const installment = requireRecord(
                    installments.find(row =>
                        sameId(
                            row.id,
                            locator.sale_installment_id,
                        ),
                    ),
                    'Installment',
                );

                const payment = requireRecord(
                    await lockDepositPaymentById(
                        locator.payment_id,
                        connection,
                    ),
                    'Payment',
                );

                const paymentAllocations =
                    await lockPaymentAllocations(
                        payment.id,
                        connection,
                    );

                const refunds =
                    await lockPaymentRefunds(
                        payment.id,
                        connection,
                    );

                assertVerifiedDepositPayment(
                    payment,
                    sale,
                    refunds,
                );

                assertRefundActivityResolved(refunds);

                const allocation = requireRecord(
                    await lockReversalAllocation(
                        input.allocationId,
                        payment.id,
                        installment.id,
                        connection,
                    ),
                    'Allocation',
                );

                if (!sameId(allocation.id, locator.id)) {
                    throw new Error(
                        'Allocation locking context changed.',
                    );
                }


                const eligible =
                    await assertReversalEligibility({
                        property,
                        sale,
                        payment,
                        allocation,
                        installment,
                        reasonCode: input.reasonCode,
                    }, connection);

                if (eligible !== true) {
                    throw new BadRequestError(
                        'Allocation reversal is not permitted.',
                    );
                }

                const before =
                    await reconcileSchedule(
                        sale,
                        installments,
                        connection,
                    );

                const evidence =
                    await lockSaleInstallmentEvidence(
                        installment.id,
                        connection,
                    );

                const reversal =
                    calculateInstallmentReversal(
                        installment,
                        evidence,
                        allocation,
                    );

                const previousBalance =
                    calculatePaymentAllocationBalance(
                        payment,
                        paymentAllocations,
                    );

                const intent = buildCommercialMutationIntent(
                    OP.ALLOCATION_REVERSE,
                    {
                        allocationId: allocation.public_id,
                        paymentId: payment.public_id,
                        amount: reversal.reversedAmount,
                        currency: sale.currency,
                        reason: input.reasonCode,
                    },
                );

                const authorized =
                    await assertFinancialMutationAuthorization({
                        authorizationContext,
                        administratorId,
                        property,
                        sale,
                        payment,
                        installment,
                        allocation,
                        operation: 'reverse_allocation',
                        proofToken: input.proofToken,
                        intent,
                    }, connection);

                if (authorized !== true) {
                    throw new BadRequestError(
                        'Financial authorization required.',
                    );
                }

                await reverseInstallmentAllocation(
                    allocation,
                    connection,
                );

                await persistInstallmentReversal({
                    saleId: sale.id,
                    installmentId: installment.id,
                    ...reversal,
                }, connection);

                await bumpInstallmentSaleVersion(
                    sale.id,
                    input.saleRowVersion,
                    connection,
                );

                const finalAllocations =
                    await lockPaymentAllocations(
                        payment.id,
                        connection,
                    );

                const finalBalance =
                    calculatePaymentAllocationBalance(
                        payment,
                        finalAllocations,
                    );

                const reversedAmount =
                    moneyUnits(reversal.reversedAmount);

                if (
                    finalBalance.total !==
                        previousBalance.total ||
                    finalBalance.allocated !==
                        previousBalance.allocated -
                            reversedAmount ||
                    finalBalance.available !==
                        previousBalance.available +
                            reversedAmount
                ) {
                    throw new Error(
                        'Reversal balance reconciliation failed.',
                    );
                }

                const reversedAllocation =
                    finalAllocations.find(row =>
                        sameId(row.id, allocation.id),
                    );

                if (
                    !reversedAllocation ||
                    reversedAllocation.reversed_at == null
                ) {
                    throw new Error(
                        'Reversal evidence missing.',
                    );
                }

                const finalInstallments =
                    await lockSaleInstallmentSchedule(
                        sale.id,
                        connection,
                    );

                const after =
                    await reconcileSchedule(
                        sale,
                        finalInstallments,
                        connection,
                    );

                if (
                    moneyUnits(after.paidAmount) !==
                    moneyUnits(before.paidAmount) -
                        reversedAmount
                ) {
                    throw new Error(
                        'Sale reversal reconciliation failed.',
                    );
                }

                const finalSale = requireRecord(
                    await lockInstallmentSale(
                        publicId,
                        property.id,
                        connection,
                    ),
                    'Sale',
                );

                if (
                    BigInt(finalSale.row_version) !==
                    BigInt(input.saleRowVersion) + 1n
                ) {
                    throw new Error(
                        'Sale version reconciliation failed.',
                    );
                }

                const audit =
                    await recordFinancialReversalAudit({
                        authorizationContext,
                        actorType: 'administrator',
                        actorId: administratorId,
                        action: 'reverse_installment_allocation',
                        saleId: sale.public_id,
                        paymentId: payment.public_id,
                        allocationId: allocation.public_id,
                        reasonCode: input.reasonCode,
                        amount: reversal.reversedAmount,
                        currency: sale.currency,
                        previousStatus:
                            reversal.previousStatus,
                        nextStatus: reversal.nextStatus,
                    }, connection);

                if (audit?.affectedRows !== 1) {
                    throw new Error(
                        'Financial reversal audit failed.',
                    );
                }

                return Object.freeze({
                    saleId: sale.public_id,
                    paymentId: payment.public_id,
                    allocationId: allocation.public_id,
                    reversedAmount:
                        reversal.reversedAmount,
                    installmentStatus:
                        reversal.nextStatus,
                    installmentPaidAmount:
                        reversal.nextPaidAmount,
                    installmentOutstandingAmount:
                        reversal.outstandingAmount,
                    paymentAvailableAmount:
                        formatDepositMoney(
                            finalBalance.available,
                        ),
                    saleRowVersion:
                        finalSale.row_version,
                    saleSummary: after,
                    refundExecuted: false,
                });
            },
        );
    }

    return Object.freeze({
        reverseAllocation,
    });
}

export async function assertSaleCancellationClearance(
    {
        sale,
        assertExternalFinancialClearance,
    },
    connection,
) {
    /*
     * Internal transaction contract.
     *
     * Caller must already hold the property
     * and sale locks.
     */

    if (
        typeof assertExternalFinancialClearance !==
            'function' ||
        !connection ||
        typeof connection.execute !== 'function'
    ) {
        throw new TypeError(
            'Transactional cancellation clearance required.',
        );
    }

    assertPendingSale(sale, sale.row_version);

    const installments =
        await lockSaleInstallmentSchedule(
            sale.id,
            connection,
        );

    const paymentIds =
        await listSaleFinancialPaymentIds(
            sale.id,
            connection,
        );

    for (const paymentId of paymentIds) {
        requireRecord(
            await lockDepositPaymentById(
                paymentId,
                connection,
            ),
            'Historical payment',
        );
    }

    for (const paymentId of paymentIds) {
        await lockPaymentAllocations(
            paymentId,
            connection,
        );

        const refunds =
            await lockPaymentRefunds(
                paymentId,
                connection,
            );

        /*
         * Completed refunds require a separate
         * authoritative clearance process.
         */

        assertRefundActivityResolved(refunds);
    }

    const allocations =
        await lockSaleAllocationHistory(
            sale.id,
            connection,
        );

    await reconcileSchedule(
        sale,
        installments,
        connection,
    );

    const clearance =
        await assertExternalFinancialClearance({
            sale,
            installments,
            allocations,
            paymentIds,
        }, connection);

    if (clearance !== true) {
        throw new BadRequestError(
            'External financial clearance required.',
        );
    }

    return assertCancellationFinanciallyClear({
        installments,
        allocations,
        unresolvedFinancialObligations: false,
    });
}

export const FINANCIAL_REVERSAL_CAPABILITIES =
    Object.freeze({
        immutableOriginalPayment: true,
        allocationHistoryPreserved: true,
        duplicateReversalProtection: true,
        installmentBalanceRecalculation: true,
        paymentBalanceReconciliation: true,
        saleVersionProtection: true,
        refundActivityProtection: true,
        cancellationClearanceContract: true,
        transactionalAuditRequired: true,
        financialAuthorizationRequired: true,
        automaticRefundExecution: false,
        automaticSaleCancellation: false,
        activationReady: false,
    });
