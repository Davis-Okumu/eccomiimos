import {
    assertCommercialTransaction,
} from './commercial.transaction.js';

import {
    hashSaleInstallmentPlan,
} from './sale.policy.js';

import {
    COMMERCIAL_ACTIVATION_ENABLED,
} from './commercial.composition.js';

import {
    BadRequestError,
} from '../../errors/validation.error.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
    moneyUnits,
} from './commercial.policy.js';

import {
    assertDepositTerms,
    assertDepositSatisfied,
    assertVerifiedDepositPayment,
    calculatePaymentAllocationBalance,
    formatDepositMoney,
} from './reservation.deposit.policy.js';

import {
    listReservationDepositPaymentIds,
    lockDepositPaymentById,
    lockPaymentAllocations,
    lockPaymentRefunds,
} from './reservation.deposit.repository.js';

import {
    lockTransferSale,
    lockTransferInstallments,
    findExistingDepositTransfer,
    insertDepositTransfer,
    reverseSourceAllocation,
    insertReplacementAllocation,
    insertTransferItem,
    persistInitialInstallmentSettlement,
    lockInstallmentAllocationEvidence,
    readTransferTotals,
} from './reservation.deposit.transfer.repository.js';

const MAXIMUM_INSTALLMENTS = 120;
const MAXIMUM_ALLOCATIONS = 10000;
const MAXIMUM_TRANSFER_ITEMS = 10000;

function requireRecord(record, label) {
    if (!record) {
        throw new Error(`${label} missing.`);
    }

    return record;
}

function equalId(left, right) {
    return normalizeDatabaseId(left) ===
        normalizeDatabaseId(right);
}

function equalNullableId(left, right) {
    if (left == null || right == null) {
        return left == null && right == null;
    }

    return equalId(left, right);
}

function compareIds(left, right) {
    const a = BigInt(left);
    const b = BigInt(right);

    return a < b ? -1 : a > b ? 1 : 0;
}

function assertSaleContext(
    sale,
    reservation,
    terms,
    salePublicId,
) {
    if (
        sale.status !== 'pending' ||
        sale.transaction_type !== 'sale' ||
        reservation.status !== 'confirmed' ||
        reservation.released_at !== null ||
        normalizePublicId(sale.public_id) !==
            normalizePublicId(salePublicId) ||
        !equalId(
            sale.reservation_id,
            reservation.id,
        ) ||
        !equalId(
            sale.client_id,
            reservation.client_id,
        ) ||
        !equalId(
            sale.property_id,
            reservation.property_id,
        ) ||
        !equalNullableId(
            sale.property_unit_id,
            reservation.property_unit_id,
        ) ||
        sale.currency !== terms.currency ||
        moneyUnits(sale.total_amount) !==
            moneyUnits(terms.agreed_amount)
    ) {
        throw new BadRequestError(
            'Sale conversion financial context is inconsistent.',
        );
    }
}

function prepareInstallments(
    rows,
    expectedTotal,
) {
    if (
        !Array.isArray(rows) ||
        rows.length === 0 ||
        rows.length > MAXIMUM_INSTALLMENTS
    ) {
        throw new Error(
            'Invalid sale installment inventory.',
        );
    }

    let total = 0n;
    const ids = new Set();

    const installments = rows.map((row, index) => {
        const id = normalizeDatabaseId(row.id);
        const amount = moneyUnits(row.amount);

        if (
            ids.has(id) ||
            Number(row.installment_number) !== index + 1 ||
            amount <= 0n ||
            moneyUnits(row.paid_amount) !== 0n ||
            row.status !== 'pending' ||
            row.paid_at !== null
        ) {
            throw new Error(
                'Installment is not eligible for initial settlement.',
            );
        }

        ids.add(id);
        total += amount;

        return {
            id,
            amount,
            paid: 0n,
        };
    });

    if (total !== expectedTotal) {
        throw new Error(
            'Installment total does not match the sale.',
        );
    }

    return installments;
}

async function collectPaymentEvidence(
    reservation,
    connection,
) {
    const reservationId =
        normalizeDatabaseId(reservation.id);

    const candidates =
        await listReservationDepositPaymentIds(
            reservationId,
            connection,
        );

    const ids = [...new Set(
        candidates.map(row =>
            normalizeDatabaseId(row.payment_id),
        ),
    )].sort(compareIds);

    const payments = new Map();
    const sources = [];

    let total = 0n;

    /*
     * Lock every payment before acquiring its
     * allocation and refund evidence.
     */
    for (const id of ids) {
        const payment = requireRecord(
            await lockDepositPaymentById(
                id,
                connection,
            ),
            'Deposit payment',
        );

        payments.set(id, {
            payment,
            balance: null,
        });
    }

    for (const id of ids) {
        const entry = payments.get(id);

        const allocations =
            await lockPaymentAllocations(
                id,
                connection,
            );

        const refunds =
            await lockPaymentRefunds(
                id,
                connection,
            );

        assertVerifiedDepositPayment(
            entry.payment,
            reservation,
            refunds,
        );

        entry.balance =
            calculatePaymentAllocationBalance(
                entry.payment,
                allocations,
            );

        let matched = false;

        for (const allocation of allocations) {
            if (
                allocation.reversed_at !== null ||
                allocation.reservation_id == null ||
                !equalId(
                    allocation.reservation_id,
                    reservationId,
                )
            ) {
                continue;
            }

            matched = true;

            const amount = moneyUnits(
                allocation.allocated_amount,
            );

            sources.push({
                id: normalizeDatabaseId(
                    allocation.id,
                ),
                paymentId: id,
                amount,
            });

            total += amount;

            if (
                sources.length >
                MAXIMUM_ALLOCATIONS
            ) {
                throw new Error(
                    'Deposit allocation limit exceeded.',
                );
            }
        }

        if (!matched) {
            throw new Error(
                'Deposit payment allocation evidence changed.',
            );
        }
    }

    return {
        payments,
        sources,
        total,
    };
}

function buildTransferPlan(
    sources,
    installments,
) {
    const plan = [];

    let installmentIndex = 0;

    for (const source of sources) {
        let remaining = source.amount;

        while (remaining > 0n) {
            const installment =
                installments[installmentIndex];

            if (!installment) {
                throw new Error(
                    'Deposit exceeds installment capacity.',
                );
            }

            const capacity =
                installment.amount -
                installment.paid;

            if (capacity === 0n) {
                installmentIndex++;
                continue;
            }

            const amount =
                remaining < capacity
                    ? remaining
                    : capacity;

            plan.push({
                source,
                installmentId: installment.id,
                amount,
            });

            if (
                plan.length >
                MAXIMUM_TRANSFER_ITEMS
            ) {
                throw new Error(
                    'Deposit transfer item limit exceeded.',
                );
            }

            installment.paid += amount;
            remaining -= amount;

            if (
                installment.paid ===
                installment.amount
            ) {
                installmentIndex++;
            }
        }
    }

    return plan;
}

async function assertPaymentBalancesPreserved(
    evidence,
    reservationId,
    connection,
) {
    for (const [paymentId, entry] of
        evidence.payments
    ) {
        const allocations =
            await lockPaymentAllocations(
                paymentId,
                connection,
            );

        const balance =
            calculatePaymentAllocationBalance(
                entry.payment,
                allocations,
            );

        if (
            balance.total !== entry.balance.total ||
            balance.allocated !== entry.balance.allocated ||
            balance.available !== entry.balance.available
        ) {
            throw new Error(
                'Payment balance changed during deposit transfer.',
            );
        }

        for (const allocation of allocations) {
            if (
                allocation.reversed_at === null &&
                allocation.reservation_id != null &&
                equalId(
                    allocation.reservation_id,
                    reservationId,
                )
            ) {
                throw new Error(
                    'Active reservation allocation remains after transfer.',
                );
            }
        }
    }
}

async function assertInstallmentEvidence(
    installments,
    connection,
) {
    for (const installment of installments) {
        const rows =
            await lockInstallmentAllocationEvidence(
                installment.id,
                connection,
            );

        if (rows.length > MAXIMUM_ALLOCATIONS) {
            throw new Error(
                'Installment allocation limit exceeded.',
            );
        }

        let total = 0n;

        for (const row of rows) {
            if (row.reversed_at === null) {
                total += moneyUnits(
                    row.allocated_amount,
                );
            }
        }

        if (total !== installment.paid) {
            throw new Error(
                'Installment payment evidence does not reconcile.',
            );
        }
    }
}

/*
 * INTERNAL SALE CONVERSION ADAPTER
 *
 * Caller must hold the property, reservation,
 * reservation terms and applicable unit locks.
 *
 * The caller owns the transaction.
 *
 * This adapter must never be registered directly
 * as an HTTP handler.
 */
export function createReservationDepositTransferAdapter({
    assertTransferAuthorization,
    recordTransferAudit,
} = {}) {
    if (
        typeof assertTransferAuthorization !== 'function' ||
        typeof recordTransferAudit !== 'function'
    ) {
        throw new TypeError(
            'Transfer authorization and audit dependencies required.',
        );
    }

    return async function reconcileReservationDeposit(
        input,
        connection,
    ) {
        if (
            !connection ||
            typeof connection.execute !== 'function'
        ) {
            throw new TypeError(
                'Existing transaction executor required.',
            );
        }

        assertCommercialTransaction(connection);

        if (!COMMERCIAL_ACTIVATION_ENABLED) {
            throw new BadRequestError(
                'Commercial deposit reconciliation is disabled.',
            );
        }

        const {
            authorizationContext,
            property,
            reservation,
            terms,
            saleId,
            salePublicId,
            installmentPlanHash,
        } = input;

        if (
            !authorizationContext ||
            !property ||
            typeof installmentPlanHash !== 'string' ||
            !/^[a-f0-9]{64}$/.test(installmentPlanHash)
        ) {
            throw new BadRequestError(
                'Authorized conversion context required.',
            );
        }

        assertDepositTerms(reservation, terms);

        const reservationId =
            normalizeDatabaseId(reservation.id);

        const normalizedSaleId =
            normalizeDatabaseId(saleId);

        const sale = requireRecord(
            await lockTransferSale(
                normalizedSaleId,
                connection,
            ),
            'Sale',
        );

        assertSaleContext(
            sale,
            reservation,
            terms,
            salePublicId,
        );

        const administratorId =
            normalizeDatabaseId(
                sale.sales_admin_id,
            );


        if (
            await findExistingDepositTransfer(
                reservationId,
                normalizedSaleId,
                connection,
            )
        ) {
            throw new BadRequestError(
                'Reservation deposit already transferred.',
            );
        }

        const rows =
            await lockTransferInstallments(
                normalizedSaleId,
                connection,
            );

        const installments =
            prepareInstallments(
                rows,
                moneyUnits(terms.agreed_amount),
            );

        const persistedPlanHash =
            hashSaleInstallmentPlan(
                rows.map(row => ({
                    installmentNumber:
                        Number(row.installment_number),
                    amount: row.amount,
                    dueDate: row.due_date,
                })),
            );

        if (
            persistedPlanHash !== installmentPlanHash
        ) {
            throw new BadRequestError(
                'Persisted installment plan differs from authorization.',
            );
        }

        if (
            normalizeDatabaseId(input.administratorId) !==
            administratorId
        ) {
            throw new BadRequestError(
                'Conversion administrator mismatch.',
            );
        }

        const authorized =
            await assertTransferAuthorization({
                authorizationContext,
                property,
                reservation,
                terms,
                sale,
                administratorId,
                installmentPlanHash:
                    persistedPlanHash,
            }, connection);

        if (authorized !== true) {
            throw new BadRequestError(
                'Initial deposit reconciliation authorization required.',
            );
        }

        /*
         * Newly created installments must not
         * contain any existing active allocations.
         */
        await assertInstallmentEvidence(
            installments,
            connection,
        );

        const evidence =
            await collectPaymentEvidence(
                reservation,
                connection,
            );

        assertDepositSatisfied(
            terms.required_deposit,
            evidence.total,
        );

        const plan =
            buildTransferPlan(
                evidence.sources,
                installments,
            );

        const plannedAmount = plan.reduce(
            (total, item) => total + item.amount,
            0n,
        );

        if (plannedAmount !== evidence.total) {
            throw new Error(
                'Deposit transfer plan does not reconcile.',
            );
        }

        const transfer =
            await insertDepositTransfer({
                reservationId,
                saleId: normalizedSaleId,
                administratorId,
                amount: formatDepositMoney(
                    evidence.total,
                ),
                currency: terms.currency,
            }, connection);

        /*
         * Preserve each original allocation.
         * Reverse it once before creating its
         * replacement installment allocations.
         */
        for (const source of evidence.sources) {
            await reverseSourceAllocation({
                allocationId: source.id,
                paymentId: source.paymentId,
                reservationId,
                amount: formatDepositMoney(
                    source.amount,
                ),
            }, connection);
        }

        for (const item of plan) {
            const amount =
                formatDepositMoney(item.amount);

            const replacement =
                await insertReplacementAllocation({
                    paymentId: item.source.paymentId,
                    saleId: normalizedSaleId,
                    installmentId: item.installmentId,
                    administratorId,
                    amount,
                }, connection);

            await insertTransferItem({
                transferId: transfer.id,
                sourceAllocationId: item.source.id,
                replacementAllocationId: replacement.id,
                installmentId: item.installmentId,
                amount,
            }, connection);
        }

        for (const installment of installments) {
            if (installment.paid === 0n) {
                continue;
            }

            await persistInitialInstallmentSettlement({
                saleId: normalizedSaleId,
                installmentId: installment.id,
                amount: formatDepositMoney(
                    installment.amount,
                ),
                paidAmount: formatDepositMoney(
                    installment.paid,
                ),
            }, connection);
        }

        await assertPaymentBalancesPreserved(
            evidence,
            reservationId,
            connection,
        );

        await assertInstallmentEvidence(
            installments,
            connection,
        );

        const persisted =
            await lockTransferInstallments(
                normalizedSaleId,
                connection,
            );

        if (
            persisted.length !== installments.length
        ) {
            throw new Error(
                'Installment inventory changed.',
            );
        }

        for (
            let index = 0;
            index < installments.length;
            index++
        ) {
            const expected = installments[index];
            const actual = persisted[index];

            const expectedStatus =
                expected.paid === 0n
                    ? 'pending'
                    : expected.paid === expected.amount
                        ? 'paid'
                        : 'partially_paid';

            if (
                !equalId(actual.id, expected.id) ||
                moneyUnits(actual.amount) !==
                    expected.amount ||
                moneyUnits(actual.paid_amount) !==
                    expected.paid ||
                actual.status !== expectedStatus ||
                (
                    expectedStatus === 'paid'
                        ? actual.paid_at == null
                        : actual.paid_at !== null
                )
            ) {
                throw new Error(
                    'Persisted installment settlement mismatch.',
                );
            }
        }

        const totals = requireRecord(
            await readTransferTotals(
                transfer.id,
                connection,
            ),
            'Deposit transfer totals',
        );

        if (
            moneyUnits(totals.transferred_amount) !==
                evidence.total ||
            Number(totals.item_count) !== plan.length
        ) {
            throw new Error(
                'Deposit transfer history does not reconcile.',
            );
        }

        const audit =
            await recordTransferAudit({
                authorizationContext,
                actorType: 'administrator',
                actorId: administratorId,
                action: 'transfer_reservation_deposit',
                transferId: transfer.public_id,
                reservationId: reservation.public_id,
                saleId: sale.public_id,
                amount: formatDepositMoney(
                    evidence.total,
                ),
                currency: terms.currency,
                sourceCount: evidence.sources.length,
                replacementCount: plan.length,
            }, connection);

        if (audit?.affectedRows !== 1) {
            throw new Error(
                'Deposit transfer audit persistence failed.',
            );
        }

        return true;
    };
}

export const DEPOSIT_TRANSFER_CAPABILITIES =
    Object.freeze({
        immutableSourceHistory: true,
        linkedReplacementAllocations: true,
        duplicateTransferProtection: true,
        deterministicPaymentLocks: true,
        exactDecimalSettlement: true,
        installmentSplitting: true,
        zeroDepositConversion: true,
        paymentBalancePreservation: true,
        installmentEvidenceReconciliation: true,
        transactionalAuditRequired: true,
                conversionAuthorityRequired: true,
        freshTransferPermissionsRequired: true,
        persistedInstallmentPlanBinding: true,
        standaloneTransferAuthorization: false,
        existingTransactionRequired: true,
        paymentCollection: false,
        refundExecution: false,
        standaloneInstallmentCollection: false,
        activationReady: false,
    });
