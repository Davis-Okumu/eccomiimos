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
    moneyUnits,
} from './commercial.policy.js';

import {
    lockOfferProperty,
} from './offer.repository.js';

import {
    assertVerifiedDepositPayment,
    calculatePaymentAllocationBalance,
    formatDepositMoney,
} from './reservation.deposit.policy.js';

import {
    lockDepositPayment,
    lockPaymentAllocations,
    lockPaymentRefunds,
} from './reservation.deposit.repository.js';

import {
    validateInstallmentAllocation,
    assertInstallmentEvidence,
    calculateInstallmentSettlement,
    summarizeSaleInstallments,
} from './installment.payment.policy.js';

import {
    findInstallmentSaleLocator,
    lockInstallmentSale,
    lockSaleInstallmentSchedule,
    lockSaleInstallmentEvidence,
    insertInstallmentPaymentAllocation,
    persistInstallmentPayment,
    bumpInstallmentSaleVersion,
} from './installment.payment.repository.js';

const transactionOptions = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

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

function assertOpenSale(sale, expectedVersion) {
    if (
        sale.status !== 'pending' ||
        sale.transaction_type !== 'sale' ||
        sale.completed_at !== null ||
        sale.cancelled_at !== null ||
        !sameId(
            sale.row_version,
            expectedVersion,
        )
    ) {
        throw new BadRequestError(
            'Sale is unavailable or has changed.',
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

    if (
        !sameId(sale.id, locator.sale_id) ||
        !sameId(sale.property_id, property.id)
    ) {
        throw new Error(
            'Sale context changed during locking.',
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

    const states = new Map();

    for (const installment of installments) {
        const evidence =
            await lockSaleInstallmentEvidence(
                installment.id,
                connection,
            );

        const state = assertInstallmentEvidence(
            installment,
            evidence,
        );

        states.set(state.id, state);
    }

    return { summary, states };
}

export function createInstallmentPaymentService({
    authorizeAdministrator,
    assertFinancialMutationAuthorization,
    assertSaleFinancialEligibility,
    recordInstallmentPaymentAudit,
} = {}) {
    for (const dependency of [
        authorizeAdministrator,
        assertFinancialMutationAuthorization,
        assertSaleFinancialEligibility,
        recordInstallmentPaymentAudit,
    ]) {
        if (typeof dependency !== 'function') {
            throw new TypeError(
                'Installment payment dependencies required.',
            );
        }
    }

    async function allocate(
        authorizationContext,
        salePublicId,
        rawInput,
    ) {
        const input =
            validateInstallmentAllocation(rawInput);

        const publicId =
            normalizePublicId(salePublicId);

        const actor =
            await authorizeAdministrator(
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

                assertOpenSale(
                    sale,
                    input.saleRowVersion,
                );

                const eligibility =
                    await assertSaleFinancialEligibility({
                        property,
                        sale,
                        administratorId,
                    }, connection);

                if (eligibility !== true) {
                    throw new BadRequestError(
                        'Sale financial eligibility required.',
                    );
                }

                const installments =
                    await lockSaleInstallmentSchedule(
                        sale.id,
                        connection,
                    );

                summarizeSaleInstallments(
                    sale,
                    installments,
                );

                const installment =
                    installments.find(row =>
                        sameId(
                            row.id,
                            input.installmentId,
                        ),
                    );

                if (!installment) {
                    throw new NotFoundError(
                        'Sale installment not found.',
                    );
                }

                const payment = requireRecord(
                    await lockDepositPayment(
                        input.paymentId,
                        connection,
                    ),
                    'Payment',
                );


                const allocations =
                    await lockPaymentAllocations(
                        payment.id,
                        connection,
                    );

                const refunds =
                    await lockPaymentRefunds(
                        payment.id,
                        connection,
                    );

                /*
                 * The existing payment policy validates
                 * completed status, ownership, currency,
                 * verification and refund activity.
                 */
                assertVerifiedDepositPayment(
                    payment,
                    sale,
                    refunds,
                );

                const balance =
                    calculatePaymentAllocationBalance(
                        payment,
                        allocations,
                    );

                /*
                 * Prevent repeated active allocation
                 * of one payment to one installment.
                 *
                 * A payment may still be distributed
                 * across different installments.
                 */
                if (allocations.some(row =>
                    row.reversed_at === null &&
                    row.sale_installment_id != null &&
                    sameId(
                        row.sale_installment_id,
                        installment.id,
                    )
                )) {
                    throw new BadRequestError(
                        'Payment already allocated to this installment.',
                    );
                }

                const before =
                    await reconcileSchedule(
                        sale,
                        installments,
                        connection,
                    );

                const state = before.states.get(
                    normalizeDatabaseId(
                        installment.id,
                    ),
                );

                const settlement =
                    calculateInstallmentSettlement(
                        state,
                        input.amount,
                        balance.available,
                    );

                const intent = buildCommercialMutationIntent(
                    OP.INSTALLMENT_ALLOCATE,
                    {
                        paymentId: payment.public_id,
                        installmentId: installment.id,
                        amount: settlement.allocatedAmount,
                        currency: sale.currency,
                    },
                );

                const authorized =
                    await assertFinancialMutationAuthorization({
                        authorizationContext,
                        administratorId,
                        property,
                        sale,
                        installment,
                        payment,
                        operation: OP.INSTALLMENT_ALLOCATE,
                        amount: settlement.allocatedAmount,
                        proofToken: input.proofToken,
                        intent,
                    }, connection);

                if (authorized !== true) {
                    throw new BadRequestError(
                        'Financial mutation authorization required.',
                    );
                }

                const allocation =
                    await insertInstallmentPaymentAllocation({
                        paymentId: payment.id,
                        saleId: sale.id,
                        installmentId: installment.id,
                        administratorId,
                        amount: settlement.allocatedAmount,
                    }, connection);

                await persistInstallmentPayment({
                    saleId: sale.id,
                    installmentId: installment.id,
                    installmentAmount:
                        formatDepositMoney(state.amount),
                    ...settlement,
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

                const allocatedAmount =
                    moneyUnits(
                        settlement.allocatedAmount,
                    );

                if (
                    finalBalance.total !==
                        balance.total ||
                    finalBalance.allocated !==
                        balance.allocated + allocatedAmount ||
                    finalBalance.available !==
                        balance.available - allocatedAmount
                ) {
                    throw new Error(
                        'Payment allocation balance mismatch.',
                    );
                }

                const inserted =
                    finalAllocations.find(row =>
                        sameId(
                            row.id,
                            allocation.id,
                        ),
                    );

                if (
                    !inserted ||
                    inserted.reversed_at !== null ||
                    !sameId(
                        inserted.sale_installment_id,
                        installment.id,
                    ) ||
                    moneyUnits(
                        inserted.allocated_amount,
                    ) !== allocatedAmount
                ) {
                    throw new Error(
                        'Inserted allocation evidence mismatch.',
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
                    moneyUnits(
                        after.summary.paidAmount,
                    ) !==
                    moneyUnits(
                        before.summary.paidAmount,
                    ) + allocatedAmount
                ) {
                    throw new Error(
                        'Sale financial totals failed reconciliation.',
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
                    await recordInstallmentPaymentAudit({
                        authorizationContext,
                        actorType: 'administrator',
                        actorId: administratorId,
                        action: 'allocate_installment_payment',
                        saleId: sale.public_id,
                        paymentId: payment.public_id,
                        allocationId: inserted.public_id,
                        installmentNumber:
                            installment.installment_number,
                        amount: settlement.allocatedAmount,
                        currency: sale.currency,
                        previousStatus:
                            settlement.previousStatus,
                        nextStatus:
                            settlement.nextStatus,
                    }, connection);

                if (audit?.affectedRows !== 1) {
                    throw new Error(
                        'Installment payment audit failed.',
                    );
                }

                return Object.freeze({
                    saleId: sale.public_id,
                    paymentId: payment.public_id,
                    allocationId: inserted.public_id,
                    installmentNumber:
                        installment.installment_number,
                    allocatedAmount:
                        settlement.allocatedAmount,
                    installmentPaidAmount:
                        settlement.nextPaidAmount,
                    installmentOutstandingAmount:
                        settlement.outstandingAmount,
                    installmentStatus:
                        settlement.nextStatus,
                    paymentAvailableAmount:
                        formatDepositMoney(
                            finalBalance.available,
                        ),
                    saleRowVersion:
                        normalizeDatabaseId(
                            finalSale.row_version,
                        ),
                    saleSummary: after.summary,
                });
            },
        );
    }

    async function getFinancialSummary(
        authorizationContext,
        salePublicId,
    ) {
        await authorizeAdministrator(
            authorizationContext,
            COMMERCIAL_PERMISSIONS.READ,
            { requiredScope: 'all' },
        );

        const publicId =
            normalizePublicId(salePublicId);

        return withTransaction(
            async connection => {
                const { sale } =
                    await lockSaleContext(
                        publicId,
                        connection,
                    );

                const installments =
                    await lockSaleInstallmentSchedule(
                        sale.id,
                        connection,
                    );

                const reconciled =
                    await reconcileSchedule(
                        sale,
                        installments,
                        connection,
                    );

                return Object.freeze({
                    saleId: sale.public_id,
                    status: sale.status,
                    rowVersion: sale.row_version,
                    ...reconciled.summary,
                    installments: installments.map(row => {
                        const state =
                            reconciled.states.get(
                                normalizeDatabaseId(row.id),
                            );

                        return {
                            installmentId:
                                normalizeDatabaseId(row.id),
                            installmentNumber:
                                row.installment_number,
                            amount:
                                formatDepositMoney(
                                    state.amount,
                                ),
                            paidAmount:
                                formatDepositMoney(
                                    state.paidAmount,
                                ),
                            outstandingAmount:
                                formatDepositMoney(
                                    state.outstandingAmount,
                                ),
                            status: state.status,
                            paidAt: row.paid_at,
                        };
                    }),
                });
            },
            transactionOptions,
        );
    }

    return Object.freeze({
        allocate,
        getFinancialSummary,
    });
}

export const INSTALLMENT_PAYMENT_CAPABILITIES =
    Object.freeze({
        existingPaymentLedger: true,
        verifiedPaymentRequired: true,
        ownershipProtection: true,
        currencyProtection: true,
        refundActivityProtection: true,
        partialSettlement: true,
        fullSettlement: true,
        overpaymentProtection: true,
        duplicateActiveAllocationProtection: true,
        exactDecimalAccounting: true,
        optimisticSaleVersion: true,
        transactionalAuditRequired: true,
        financialAuthorizationRequired: true,
        administratorFinancialSummary: true,
        automaticSaleCompletion: false,
        refundExecution: false,
        allocationReversal: false,
        activationReady: false,
    });
