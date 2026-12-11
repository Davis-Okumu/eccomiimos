import {
    publishBusinessNotification,
} from '../notifications/business-notification.service.js';

import {
    BUSINESS_NOTIFICATION_EVENTS,
} from '../notifications/business-notification.policy.js';

import {
    withCommercialTransaction,
    assertCommercialTransaction,
} from './commercial.transaction.js';

import {
    COMMERCIAL_ACTIVATION_ENABLED,
} from './commercial.composition.js';

import {
    COMMERCIAL_OPERATIONS as OP,
} from './commercial.permissions.js';

import {
    buildCommercialMutationIntent,
} from './commercial.intent.js';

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
} from './commercial.policy.js';

import {
    lockOfferProperty,
} from './offer.repository.js';

import {
    findInstallmentSaleLocator,
    lockInstallmentSale,
    lockSaleInstallmentSchedule,
    lockSaleInstallmentEvidence,
} from './installment.payment.repository.js';

import {
    summarizeSaleInstallments,
    assertInstallmentEvidence,
} from './installment.payment.policy.js';

import {
    lockDepositPaymentById,
    lockPaymentAllocations,
    lockPaymentRefunds,
} from './reservation.deposit.repository.js';

import {
    assertVerifiedDepositPayment,
    calculatePaymentAllocationBalance,
} from './reservation.deposit.policy.js';

import {
    listSaleFinancialPaymentIds,
    lockSaleAllocationHistory,
} from './financial.reversal.repository.js';

import {
    assertSaleCancellationClearance,
} from './financial.reversal.service.js';

import {
    validateSaleFinalization,
    sameDatabaseId,
    assertFinalizableSale,
    assertFinalizationInventory,
    assertFullySettledSale,
    assertFinalizationReplay,
} from './sale.lifecycle.policy.js';

import {
    lockFinalizationReservation,
    lockFinalizationUnit,
    lockFinalizationRecord,
    lockFinalizationConflicts,
    lockCurrentOwnership,
    findSaleOwnershipHistory,
    insertSaleOwnershipHistory,
    persistFinalizedSale,
    settleWholePropertyInventory,
    settleUnitInventory,
    insertSaleFinalization,
} from './sale.lifecycle.repository.js';



function requireRecord(record, label) {
    if (!record) {
        throw new NotFoundError(
            `${label} not found.`,
        );
    }

    return record;
}

function requireApproval(value, message) {
    if (value !== true) {
        throw new BadRequestError(message);
    }
}

async function lockLifecycleContext(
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
        !sameDatabaseId(
            sale.id,
            locator.sale_id,
        ) ||
        !sameDatabaseId(
            sale.property_id,
            property.id,
        )
    ) {
        throw new Error(
            'Sale locking context changed.',
        );
    }

    return { property, sale };
}

async function verifyCompletionFinancialEvidence(
    sale,
    connection,
) {
    const installments =
        await lockSaleInstallmentSchedule(
            sale.id,
            connection,
        );

    const summary =
        summarizeSaleInstallments(
            sale,
            installments,
        );

    assertFullySettledSale(sale, summary);

    const paymentIds =
        await listSaleFinancialPaymentIds(
            sale.id,
            connection,
        );

    const payments = new Map();

    // Lock payment rows in ascending database-ID order.
    for (const paymentId of paymentIds) {
        const payment = requireRecord(
            await lockDepositPaymentById(
                paymentId,
                connection,
            ),
            'Payment',
        );

        payments.set(paymentId, payment);
    }

    const paymentEvidence = new Map();

    for (const paymentId of paymentIds) {
        const payment = payments.get(paymentId);

        const allocations =
            await lockPaymentAllocations(
                paymentId,
                connection,
            );

        const refunds =
            await lockPaymentRefunds(
                paymentId,
                connection,
            );

        calculatePaymentAllocationBalance(
            payment,
            allocations,
        );

        paymentEvidence.set(paymentId, {
            payment,
            allocations,
            refunds,
        });
    }

    const history =
        await lockSaleAllocationHistory(
            sale.id,
            connection,
        );

    const installmentIds = new Set(
        installments.map(row =>
            normalizeDatabaseId(row.id),
        ),
    );

    let verifiedTotal = 0n;

    for (const allocation of history) {
        if (
            !installmentIds.has(
                normalizeDatabaseId(
                    allocation.sale_installment_id,
                ),
            )
        ) {
            throw new Error(
                'Unexpected installment allocation.',
            );
        }

        if (allocation.reversed_at !== null) {
            continue;
        }

        const evidence = paymentEvidence.get(
            normalizeDatabaseId(
                allocation.payment_id,
            ),
        );

        if (!evidence) {
            throw new Error(
                'Payment evidence missing.',
            );
        }

        assertVerifiedDepositPayment(
            evidence.payment,
            sale,
            evidence.refunds,
        );

        const matches =
            evidence.allocations.filter(row =>
                sameDatabaseId(
                    row.id,
                    allocation.id,
                ) &&
                sameDatabaseId(
                    row.sale_installment_id,
                    allocation.sale_installment_id,
                ) &&
                row.reversed_at === null &&
                moneyUnits(row.allocated_amount) ===
                    moneyUnits(
                        allocation.allocated_amount,
                    ),
            );

        if (matches.length !== 1) {
            throw new Error(
                'Payment allocation evidence mismatch.',
            );
        }

        verifiedTotal += moneyUnits(
            allocation.allocated_amount,
        );
    }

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

    if (
        verifiedTotal !==
            moneyUnits(sale.total_amount)
    ) {
        throw new BadRequestError(
            'Verified payments do not settle the sale.',
        );
    }

    return summary;
}

export function createSaleLifecycleService({
    authorizeAdministrator,
    assertFreshFinalizationAuthorization,
    assertFinalizationAuthorization,
    assertLegalCompletionReadiness,
    assertExternalFinancialClearance,
    assertOwnershipTransferEligibility,
    recordSaleFinalizationAudit,
    withClearanceActor,
} = {}) {
    const dependencies = [
        authorizeAdministrator,
        assertFreshFinalizationAuthorization,
        assertFinalizationAuthorization,
        assertLegalCompletionReadiness,
        assertExternalFinancialClearance,
        assertOwnershipTransferEligibility,
        recordSaleFinalizationAudit,
        withClearanceActor,
    ];

    for (const dependency of dependencies) {
        if (typeof dependency !== 'function') {
            throw new TypeError(
                'Sale lifecycle dependencies required.',
            );
        }
    }

    async function finalize(
        operation,
        authorizationContext,
        salePublicId,
        rawInput,
    ) {
        const input =
            validateSaleFinalization(
                operation,
                rawInput,
            );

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
                'Commercial sale finalization is disabled.',
            );
        }

        return withCommercialTransaction(
            async connection => {
                assertCommercialTransaction(connection);

                const canonicalOperation =
                    operation === 'complete'
                        ? OP.SALE_COMPLETE
                        : OP.SALE_CANCEL;

                return withClearanceActor({
                    authorizationContext,
                    administratorId,
                    operation: canonicalOperation,
                }, connection, async () => {

                const freshActor =
                    await assertFreshFinalizationAuthorization({
                        authorizationContext,
                        administratorId,
                        operation: canonicalOperation,
                    }, connection);

                if (
                    normalizeDatabaseId(
                        freshActor?.administratorId,
                    ) !== administratorId
                ) {
                    throw new BadRequestError(
                        'Finalization administrator mismatch.',
                    );
                }

                const { property, sale } =
                    await lockLifecycleContext(
                        publicId,
                        connection,
                    );


                const existing =
                    await lockFinalizationRecord(
                        sale.id,
                        input.requestId,
                        connection,
                    );

                if (existing.length > 1) {
                    throw new Error(
                        'Conflicting finalization history.',
                    );
                }

                if (existing.length === 1) {
                    assertFinalizationReplay(
                        existing[0],
                        sale,
                        input,
                        administratorId,
                    );

                    return Object.freeze({
                        saleId: sale.public_id,
                        requestId: input.requestId,
                        status: sale.status,
                        rowVersion: sale.row_version,
                        replayed: true,
                    });
                }

                assertFinalizableSale(
                    sale,
                    property,
                    input,
                );

                const intent =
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
                                reason:
                                    input.reasonCode,
                            },
                    );

                requireApproval(
                    await assertFinalizationAuthorization({
                        authorizationContext,
                        administratorId,
                        property,
                        sale,
                        operation,
                        proofToken: input.proofToken,
                        intent,
                    }, connection),

                    'Sale finalization authorization required.',
                );

                const reservation = requireRecord(
                    await lockFinalizationReservation(
                        sale.reservation_id,
                        connection,
                    ),
                    'Reservation',
                );

                const unit =
                    sale.property_unit_id == null
                        ? null
                        : requireRecord(
                            await lockFinalizationUnit(
                                property.id,
                                sale.property_unit_id,
                                connection,
                            ),
                            'Property unit',
                        );

                assertFinalizationInventory(
                    sale,
                    reservation,
                    unit,
                );

                const conflicts =
                    await lockFinalizationConflicts(
                        sale,
                        connection,
                    );

                if (
                    conflicts.reservationConflict ||
                    conflicts.saleConflict ||
                    conflicts.leaseConflict
                ) {
                    throw new BadRequestError(
                        'Conflicting commercial activity prevents finalization.',
                    );
                }

                const ownershipHistory =
                    await findSaleOwnershipHistory(
                        sale.id,
                        connection,
                    );

                if (ownershipHistory.length !== 0) {
                    throw new Error(
                        'Unexpected existing sale ownership history.',
                    );
                }

                let ownership = null;
                let settledAmount = '0.0000';

                if (operation === 'complete') {
                    const summary =
                        await verifyCompletionFinancialEvidence(
                            sale,
                            connection,
                        );

                    settledAmount =
                        summary.paidAmount;

                    requireApproval(
                        await assertLegalCompletionReadiness({
                            authorizationContext,
                            administratorId,
                            property,
                            sale,
                            reservation,
                            unit,
                            financialSummary: summary,
                        }, connection),

                        'Legal completion clearance required.',
                    );

                    const currentOwner =
                        await lockCurrentOwnership(
                            sale,
                            connection,
                        );

                    requireApproval(
                        await assertOwnershipTransferEligibility({
                            authorizationContext,
                            administratorId,
                            property,
                            sale,
                            reservation,
                            unit,
                            currentOwner,
                        }, connection),

                        'Ownership recording is not authorized.',
                    );

                    ownership =
                        await insertSaleOwnershipHistory(
                            sale,
                            currentOwner?.new_owner_id ?? null,
                            connection,
                        );
                } else {
                    await assertSaleCancellationClearance({
                        sale,
                        assertExternalFinancialClearance,
                    }, connection);
                }

                await persistFinalizedSale(
                    sale,
                    input,
                    connection,
                );

                if (unit) {
                    await settleUnitInventory(
                        unit,
                        operation,
                        connection,
                    );
                } else {
                    await settleWholePropertyInventory(
                        property.id,
                        operation,
                        administratorId,
                        connection,
                    );
                }

                const finalSale = requireRecord(
                    await lockInstallmentSale(
                        publicId,
                        property.id,
                        connection,
                    ),
                    'Finalized sale',
                );

                if (
                    finalSale.status !==
                        input.finalStatus ||
                    BigInt(finalSale.row_version) !==
                        BigInt(input.saleRowVersion) + 1n
                ) {
                    throw new Error(
                        'Sale finalization reconciliation failed.',
                    );
                }

                if (
                    operation === 'complete'
                        ? (
                            finalSale.completed_at == null ||
                            finalSale.cancelled_at !== null
                        )
                        : (
                            finalSale.cancelled_at == null ||
                            finalSale.completed_at !== null
                        )
                ) {
                    throw new Error(
                        'Sale terminal timestamp mismatch.',
                    );
                }

                if (unit) {
                    const finalUnit = requireRecord(
                        await lockFinalizationUnit(
                            property.id,
                            unit.id,
                            connection,
                        ),
                        'Finalized unit',
                    );

                    if (
                        finalUnit.status !==
                            (
                                operation === 'complete'
                                    ? 'sold'
                                    : 'active'
                            ) ||
                        Number(finalUnit.is_available) !==
                            (
                                operation === 'complete'
                                    ? 0
                                    : 1
                            ) ||
                        BigInt(finalUnit.row_version) !==
                            BigInt(unit.row_version) + 1n
                    ) {
                        throw new Error(
                            'Unit settlement reconciliation failed.',
                        );
                    }
                } else {
                    const finalProperty = requireRecord(
                        await lockOfferProperty(
                            property.public_id,
                            connection,
                        ),
                        'Finalized property',
                    );

                    if (
                        finalProperty.status !==
                            (
                                operation === 'complete'
                                    ? 'sold'
                                    : 'available'
                            ) ||
                        finalProperty.visibility !== 'private'
                    ) {
                        throw new Error(
                            'Property settlement reconciliation failed.',
                        );
                    }
                }

                await insertSaleFinalization({
                    requestId: input.requestId,
                    saleId: sale.id,
                    administratorId,
                    operation,
                    finalStatus: input.finalStatus,
                    reasonCode: input.reasonCode,
                    saleAmount: sale.total_amount,
                    settledAmount,
                    currency: sale.currency,
                    previousRowVersion:
                        input.saleRowVersion,
                    finalRowVersion:
                        finalSale.row_version,
                    ownershipHistoryId:
                        ownership?.id ?? null,
                }, connection);

                const audit =
                    await recordSaleFinalizationAudit({
                        authorizationContext,
                        actorType: 'administrator',
                        actorId: administratorId,

                        action:
                            operation === 'complete'
                                ? 'complete_property_sale'
                                : 'cancel_property_sale',

                        saleId: sale.public_id,
                        propertyId: property.public_id,
                        requestId: input.requestId,
                        reasonCode: input.reasonCode,
                        previousStatus: 'pending',
                        nextStatus: input.finalStatus,
                        ownershipHistoryId:
                            ownership?.public_id ?? null,
                    }, connection);

                if (audit?.affectedRows !== 1) {
                    throw new Error(
                        'Sale finalization audit failed.',
                    );
                }

                // Notify only after the existing terminal-state,
                // inventory, financial evidence and audit checks.
                if (operation === 'complete') {
                    if (
                        String(finalSale.client_id) !==
                        String(sale.client_id)
                    ) {
                        throw new Error(
                            'Finalized sale customer identity changed.',
                        );
                    }

                    await publishBusinessNotification({
                        eventName:
                            BUSINESS_NOTIFICATION_EVENTS.PROPERTY_SALE_COMPLETED,

                        clientId: finalSale.client_id,
                        subjectPublicId: finalSale.public_id,
                        occurrence: 'completed',
                    }, connection);
                }

                return Object.freeze({
                    saleId: finalSale.public_id,
                    propertyId: property.public_id,
                    requestId: input.requestId,
                    status: finalSale.status,
                    rowVersion: finalSale.row_version,
                    settledAmount,
                    currency: sale.currency,
                    ownershipHistoryId:
                        ownership?.public_id ?? null,
                    refundExecuted: false,
                    legalTitleTransferred: false,
                    replayed: false,
                });

                });
            },
        );
    }

    return Object.freeze({
        complete(
            authorizationContext,
            salePublicId,
            input,
        ) {
            return finalize(
                'complete',
                authorizationContext,
                salePublicId,
                input,
            );
        },

        cancel(
            authorizationContext,
            salePublicId,
            input,
        ) {
            return finalize(
                'cancel',
                authorizationContext,
                salePublicId,
                input,
            );
        },
    });
}

export const SALE_LIFECYCLE_CAPABILITIES =
    Object.freeze({
        transactionalCompletion: true,
        transactionalCancellation: true,
        verifiedPaymentReconciliation: true,
        installmentEvidenceReconciliation: true,
        inventorySettlement: true,
        ownershipHistoryRecording: true,
        duplicateFinalizationProtection: true,
        idempotentFinalization: true,
        optimisticConcurrency: true,
        transactionalAuditRequired: true,
        legalClearanceRequired: true,
        externalFinancialClearanceRequired: true,
        automaticRefundExecution: false,
        automaticLegalTitleTransfer: false,
        automaticRepublication: false,
        activationReady: false,
    });
