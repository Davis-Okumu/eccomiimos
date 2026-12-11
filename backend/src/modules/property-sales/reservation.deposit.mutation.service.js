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

import { z } from 'zod';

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
    normalizePublicId,
    normalizeDatabaseId,
    normalizeMoney,
    moneyUnits,
} from './commercial.policy.js';

import {
    lockOfferProperty,
    lockOfferClient,
} from './offer.repository.js';

import {
    findReservationLocator,
    lockReservation,
    lockReservationUnit,
    findReservation,
    findCommercialInventoryConflict,
} from './reservation.repository.js';

import {
    lockReservationTerms,
} from './reservation.terms.repository.js';

import {
    lockDepositPayment,
    lockDepositPaymentById,
    lockPaymentAllocations,
    lockPaymentRefunds,
    listReservationDepositPaymentIds,
} from './reservation.deposit.repository.js';

import {
    assertVerifiedDepositPayment,
    calculatePaymentAllocationBalance,
    assertDepositTerms,
    formatDepositMoney,
} from './reservation.deposit.policy.js';

import {
    inspectReservationDeposit,
    getReservationDepositSummary,
} from './reservation.deposit.service.js';

import {
    lockAllocationRequest,
    insertReservationDepositAllocation,
    bumpDepositReservationVersion,
    persistDepositConfirmation,
} from './reservation.deposit.mutation.repository.js';

const TRANSACTION_OPTIONS = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

const uuidSchema = z.string().uuid();

const versionSchema = z.string().regex(
    /^[1-9][0-9]{0,19}$/,
);

const commercialProofSchema = z.string()
    .min(1)
    .max(256);

const allocationSchema = z.object({
    proofToken: commercialProofSchema,
    requestId: uuidSchema,
    paymentId: uuidSchema,
    reservationRowVersion: versionSchema,
    amount: z.string().regex(
        /^(0|[1-9][0-9]{0,14})(\.[0-9]{1,4})?$/,
    ),
}).strict();

const confirmationSchema = z.object({
    proofToken: commercialProofSchema,
    reservationRowVersion: versionSchema,
}).strict();

function validate(schema, input) {
    const result = schema.safeParse(input);

    if (!result.success) {
        throw new BadRequestError(
            'Invalid reservation deposit request.',
        );
    }

    return result.data;
}

function requireRecord(record, label) {
    if (!record) {
        throw new NotFoundError(
            `${label} not found.`,
        );
    }

    return record;
}

function assertPendingReservation(
    reservation,
    expectedVersion,
) {
    if (
        reservation.status !== 'pending' ||
        reservation.released_at !== null ||
        Number(reservation.is_expired) !== 0 ||
        normalizeDatabaseId(reservation.row_version) !==
            normalizeDatabaseId(expectedVersion)
    ) {
        throw new BadRequestError(
            'Reservation is unavailable or has changed.',
        );
    }
}

async function lockReservationContext(
    reservationPublicId,
    connection,
) {
    const locator = requireRecord(
        await findReservationLocator(
            reservationPublicId,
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
            reservationPublicId,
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

    assertDepositTerms(reservation, terms);

    return {
        property,
        reservation,
        terms,
    };
}

async function assertInventory(
    locked,
    connection,
) {
    const {
        property,
        reservation,
    } = locked;

    requireRecord(
        await lockOfferClient(
            reservation.client_id,
            connection,
        ),
        'Client',
    );

    if (
        property.archived_at !== null ||
        property.currency !== reservation.currency
    ) {
        throw new BadRequestError(
            'Reservation inventory is unavailable.',
        );
    }

    let unit = null;

    if (reservation.property_unit_id === null) {
        if (property.status !== 'reserved') {
            throw new BadRequestError(
                'Property reservation state is inconsistent.',
            );
        }
    } else {
        unit = requireRecord(
            await lockReservationUnit(
                property.id,
                reservation.property_unit_id,
                connection,
            ),
            'Property unit',
        );

        if (
            property.status !== 'available' ||
            unit.status !== 'reserved' ||
            unit.currency !== reservation.currency
        ) {
            throw new BadRequestError(
                'Unit reservation state is inconsistent.',
            );
        }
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

    return unit;
}

/*
 * All payment locks are acquired in numeric ID order.
 * The property and reservation must already be locked.
 *
 * The target payment is included before evidence
 * inspection so multiple payment allocations do not
 * acquire payment locks in conflicting orders.
 */
async function lockDepositPaymentSet(
    reservationId,
    targetPaymentId,
    connection,
) {
    const rows =
        await listReservationDepositPaymentIds(
            reservationId,
            connection,
        );

    const ids = new Set(
        rows.map(row =>
            normalizeDatabaseId(row.payment_id),
        ),
    );

    ids.add(
        normalizeDatabaseId(targetPaymentId),
    );

    const ordered = [...ids].sort((left, right) => {
        const a = BigInt(left);
        const b = BigInt(right);

        return a < b ? -1 : a > b ? 1 : 0;
    });

    for (const id of ordered) {
        requireRecord(
            await lockDepositPaymentById(
                id,
                connection,
            ),
            'Payment',
        );
    }
}

export function createReservationDepositMutationService({
    authorizeAdministrator,
    authorizeClient,
    authorizePaymentAllocation,
    assertDepositMutationEligibility,
    recordDepositAudit,
} = {}) {
    const dependencies = {
        authorizeAdministrator,
        authorizeClient,
        authorizePaymentAllocation,
        assertDepositMutationEligibility,
        recordDepositAudit,
    };

    for (const [name, dependency] of Object.entries(
        dependencies,
    )) {
        if (typeof dependency !== 'function') {
            throw new TypeError(
                `${name} is required.`,
            );
        }
    }

    async function resolveAdministrator(context) {
        const actor = await authorizeAdministrator(
            context,
            COMMERCIAL_PERMISSIONS.UPDATE,
            { requiredScope: 'all' },
        );

        const administratorId =
            normalizeDatabaseId(
                actor?.administratorId,
            );

        const allowed =
            await authorizePaymentAllocation(
                context,
                administratorId,
            );

        if (allowed !== true) {
            throw new BadRequestError(
                'Payment allocation authorization required.',
            );
        }

        return administratorId;
    }

    async function audit(
        context,
        administratorId,
        reservation,
        action,
        details,
        connection,
    ) {
        const result = await recordDepositAudit({
            authorizationContext: context,
            actorType: 'administrator',
            actorId: administratorId,
            reservationId: reservation.public_id,
            action,
            ...details,
        }, connection);

        if (result?.affectedRows !== 1) {
            throw new Error(
                'Deposit audit persistence failed.',
            );
        }
    }

    async function allocateDeposit(
        context,
        reservationPublicId,
        body,
    ) {
        const administratorId =
            await resolveAdministrator(context);

        const publicId =
            normalizePublicId(reservationPublicId);

        const input = validate(
            allocationSchema,
            body,
        );

        const requestId =
            normalizePublicId(input.requestId);

        const amount =
            normalizeMoney(input.amount);

        const requestedUnits =
            moneyUnits(amount);

        if (requestedUnits <= 0n) {
            throw new BadRequestError(
                'Positive deposit allocation required.',
            );
        }

        if (!COMMERCIAL_ACTIVATION_ENABLED) {
            throw new BadRequestError(
                'Commercial financial mutations are disabled.',
            );
        }

        return withCommercialTransaction(async connection => {
            assertCommercialTransaction(connection);
            const locked =
                await lockReservationContext(
                    publicId,
                    connection,
                );

            const {
                property,
                reservation,
                terms,
            } = locked;

            /*
             * Resolve the target without taking a
             * payment lock before the ordered lock set.
             */
            const [paymentRows] =
                await connection.execute(
                    `SELECT CAST(id AS CHAR) AS id
                     FROM payments
                     WHERE public_id = ?`,
                    [
                        normalizePublicId(
                            input.paymentId,
                        ),
                    ],
                );

            const locator = requireRecord(
                paymentRows[0],
                'Payment',
            );

            const existing =
                await lockAllocationRequest(
                    requestId,
                    connection,
                );

            if (existing) {
                if (
                    existing.reversed_at !== null ||
                    existing.reservation_id === null ||
                    normalizeDatabaseId(
                        existing.reservation_id,
                    ) !== reservation.id ||
                    normalizeDatabaseId(
                        existing.payment_id,
                    ) !== normalizeDatabaseId(
                        locator.id,
                    ) ||
                    normalizeDatabaseId(
                        existing.allocated_by_admin_id,
                    ) !== administratorId ||
                    moneyUnits(
                        existing.allocated_amount,
                    ) !== requestedUnits
                ) {
                    throw new BadRequestError(
                        'Allocation request identifier conflict.',
                    );
                }

                return Object.freeze({
                    allocationId: requestId,
                    reservationId: publicId,
                    amount,
                    replayed: true,
                });
            }

            assertPendingReservation(
                reservation,
                input.reservationRowVersion,
            );

            const unit = await assertInventory(
                locked,
                connection,
            );


            await lockDepositPaymentSet(
                reservation.id,
                locator.id,
                connection,
            );

            const payment = requireRecord(
                await lockDepositPayment(
                    input.paymentId,
                    connection,
                ),
                'Payment',
            );

            if (
                normalizeDatabaseId(payment.id) !==
                normalizeDatabaseId(locator.id)
            ) {
                throw new Error(
                    'Payment locator mismatch.',
                );
            }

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

            assertVerifiedDepositPayment(
                payment,
                reservation,
                refunds,
            );

            const balance =
                calculatePaymentAllocationBalance(
                    payment,
                    allocations,
                );

            const evidence =
                await inspectReservationDeposit(
                    locked,
                    connection,
                );

            if (
                evidence.excessAmount > 0n ||
                requestedUnits > balance.available ||
                requestedUnits >
                    evidence.outstandingAmount
            ) {
                throw new BadRequestError(
                    'Allocation exceeds available funds or outstanding deposit.',
                );
            }

            const intent = buildCommercialMutationIntent(
                OP.DEPOSIT_ALLOCATE,
                {
                    requestId,
                    paymentId: payment.public_id,
                    amount,
                    currency: reservation.currency,
                },
            );

            const eligible =
                await assertDepositMutationEligibility({
                    authorizationContext: context,
                    administratorId,
                    property,
                    reservation,
                    terms,
                    unit,
                    operation: 'allocate',
                    proofToken: input.proofToken,
                    intent,
                }, connection);

            if (eligible !== true) {
                throw new BadRequestError(
                    'Deposit allocation authorization not confirmed.',
                );
            }

            await insertReservationDepositAllocation({
                requestId,
                administratorId,
                paymentId: payment.id,
                reservationId: reservation.id,
                amount,
            }, connection);

            await bumpDepositReservationVersion(
                reservation.id,
                reservation.row_version,
                connection,
            );

            const updated =
                await inspectReservationDeposit(
                    locked,
                    connection,
                );

            if (
                updated.verifiedAllocatedAmount !==
                    evidence.verifiedAllocatedAmount +
                    requestedUnits ||
                updated.excessAmount !== 0n
            ) {
                throw new Error(
                    'Post-allocation reconciliation failed.',
                );
            }

            await audit(
                context,
                administratorId,
                reservation,
                'allocate_reservation_deposit',
                {
                    allocationId: requestId,
                    paymentId: payment.public_id,
                    amount,
                    currency: reservation.currency,
                },
                connection,
            );

            return Object.freeze({
                allocationId: requestId,
                reservationId: publicId,
                amount,
                currency: reservation.currency,
                replayed: false,
                depositSatisfied: updated.satisfied,
                outstandingAmount: formatDepositMoney(
                    updated.outstandingAmount,
                ),
                rowVersion: String(
                    BigInt(reservation.row_version) + 1n,
                ),
            });
        });
    }

    async function confirmReservation(
        context,
        reservationPublicId,
        body,
    ) {
        const administratorId =
            await resolveAdministrator(context);

        const publicId =
            normalizePublicId(reservationPublicId);

        const input = validate(
            confirmationSchema,
            body,
        );

        if (!COMMERCIAL_ACTIVATION_ENABLED) {
            throw new BadRequestError(
                'Commercial financial mutations are disabled.',
            );
        }

        return withCommercialTransaction(async connection => {
            assertCommercialTransaction(connection);
            const locked =
                await lockReservationContext(
                    publicId,
                    connection,
                );

            const {
                property,
                reservation,
                terms,
            } = locked;

            assertPendingReservation(
                reservation,
                input.reservationRowVersion,
            );

            const unit = await assertInventory(
                locked,
                connection,
            );


            const evidence =
                await inspectReservationDeposit(
                    locked,
                    connection,
                );

            if (!evidence.satisfied) {
                throw new BadRequestError(
                    'Required deposit has not been satisfied.',
                );
            }

            const intent = buildCommercialMutationIntent(
                OP.RESERVATION_CONFIRM,
                {
                    requiredDeposit: formatDepositMoney(
                        evidence.requiredAmount,
                    ),
                    verifiedDeposit: formatDepositMoney(
                        evidence.verifiedAllocatedAmount,
                    ),
                    currency: reservation.currency,
                },
            );

            const eligible =
                await assertDepositMutationEligibility({
                    authorizationContext: context,
                    administratorId,
                    property,
                    reservation,
                    terms,
                    unit,
                    operation: 'confirm',
                    proofToken: input.proofToken,
                    intent,
                }, connection);

            if (eligible !== true) {
                throw new BadRequestError(
                    'Reservation confirmation authorization not confirmed.',
                );
            }

            await persistDepositConfirmation(
                reservation.id,
                reservation.row_version,
                connection,
            );

            await audit(
                context,
                administratorId,
                reservation,
                'confirm_reservation_deposit',
                {
                    previousStatus: 'pending',
                    nextStatus: 'confirmed',
                    amount: formatDepositMoney(
                        evidence.verifiedAllocatedAmount,
                    ),
                    currency: reservation.currency,
                },
                connection,
            );

            return requireRecord(
                await findReservation(
                    publicId,
                    null,
                    connection,
                ),
                'Confirmed reservation',
            );
        });
    }

    async function getClientDepositSummary(
        context,
        reservationPublicId,
    ) {
        const actor = await authorizeClient(context);

        const clientId =
            normalizeDatabaseId(actor?.clientId);

        const publicId =
            normalizePublicId(reservationPublicId);

        return withTransaction(async connection => {
            const locator = requireRecord(
                await findReservationLocator(
                    publicId,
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
                    publicId,
                    property.id,
                    clientId,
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

            return getReservationDepositSummary({
                reservation,
                terms,
            }, connection);
        }, TRANSACTION_OPTIONS);
    }

    return Object.freeze({
        allocateDeposit,
        confirmReservation,
        getClientDepositSummary,
    });
}

export const DEPOSIT_MUTATION_CAPABILITIES =
    Object.freeze({
        administratorAllocation: true,
        separatePaymentAuthorization: true,
        clientDepositSummary: true,
        requestReplayProtection: true,
        optimisticConcurrency: true,
        exactDecimalAccounting: true,
        postMutationReconciliation: true,
        transactionalAuditContract: true,
        reservationConfirmation: true,
        providerPaymentCollection: false,
        refundExecution: false,
        depositTransfer: false,
        activationReady: false,
    });
