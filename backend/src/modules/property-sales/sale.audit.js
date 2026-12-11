import {
    AUDIT_ACTION,
    AUDIT_OUTCOME,
    AUDIT_SEVERITY,
} from '../../constants/audit.constants.js';

import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    assertAuditContext,
} from '../audit/audit.context.js';

import {
    recordTrustedAuditEvent,
} from '../audit/audit.service.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
    normalizeCurrency,
    moneyUnits,
} from './commercial.policy.js';

import {
    assertCommercialTransaction,
} from './commercial.transaction.js';

import {
    COMMERCIAL_OPERATIONS as OP,
} from './commercial.permissions.js';

function assertCondition(condition) {
    if (!condition) {
        throw new AuthorizationError();
    }
}

function normalizeCount(value) {
    if (
        !Number.isSafeInteger(value) ||
        value < 1 ||
        value > 100000
    ) {
        throw new TypeError(
            'Invalid audit record count.',
        );
    }

    return value;
}

export function createSaleAuditAdapters({
    security,
} = {}) {
    if (
        !security ||
        typeof security.authorizeAdministratorOperation
            !== 'function'
    ) {
        throw new TypeError(
            'Shared commercial security required.',
        );
    }

    async function resolveAuditContext(
        input,
        operation,
        connection,
    ) {
        assertCommercialTransaction(connection);

        assertCondition(
            input &&
            ['admin', 'administrator'].includes(
                input.actorType,
            ),
        );

        const actor =
            await security.authorizeAdministratorOperation(
                input.authorizationContext,
                operation,
            );

        const actorId =
            normalizeDatabaseId(input.actorId);

        assertCondition(
            normalizeDatabaseId(
                actor.administratorId,
            ) === actorId,
        );

        const context =
            assertAuditContext(actor.auditContext);

        assertCondition(
            context.actorType === 'admin' &&
            context.source === 'http' &&
            normalizeDatabaseId(
                context.administratorId,
            ) === actorId,
        );

        return context;
    }

    async function persist(
        context,
        event,
        connection,
    ) {
        assertCommercialTransaction(connection);

        const result =
            await recordTrustedAuditEvent(
                context,
                {
                    ...event,

                    outcome:
                        AUDIT_OUTCOME.SUCCESS,

                    severity:
                        AUDIT_SEVERITY.INFO,
                },
                connection,
            );

        if (result?.affectedRows !== 1) {
            throw new Error(
                'Commercial audit persistence failed.',
            );
        }

        return result;
    }

    async function recordSaleAudit(
        input,
        connection,
    ) {
        const context =
            await resolveAuditContext(
                input,
                OP.SALE_CREATE,
                connection,
            );

        assertCondition(
            input.action === 'create' &&
            input.previousStatus === null &&
            input.nextStatus === 'pending' &&
            input.operationCode ===
                'RESERVATION_CONVERSION',
        );

        normalizePublicId(input.reservationId);

        return persist(
            context,
            {
                action: AUDIT_ACTION.CREATE,

                resourceType:
                    'property_sales',

                resourceId:
                    normalizePublicId(
                        input.saleId,
                    ),

                metadata: {
                    operationCode:
                        'RESERVATION_CONVERSION',

                    affectedCount: 1,
                },
            },
            connection,
        );
    }

    async function recordTransferAudit(
        input,
        connection,
    ) {
        const context =
            await resolveAuditContext(
                input,
                OP.DEPOSIT_TRANSFER,
                connection,
            );

        assertCondition(
            input.action ===
                'transfer_reservation_deposit',
        );

        normalizePublicId(input.reservationId);
        normalizePublicId(input.saleId);
        normalizeCurrency(input.currency);

        assertCondition(
            moneyUnits(input.amount) > 0n,
        );

        normalizeCount(input.sourceCount);

        const replacementCount =
            normalizeCount(
                input.replacementCount,
            );

        return persist(
            context,
            {
                action: AUDIT_ACTION.CREATE,

                resourceType:
                    'reservation_deposit_transfers',

                resourceId:
                    normalizePublicId(
                        input.transferId,
                    ),

                metadata: {
                    operationCode:
                        'RESERVATION_DEPOSIT_TRANSFER',

                    affectedCount: 1,

                    recordCount:
                        replacementCount,
                },
            },
            connection,
        );
    }

    async function recordSaleFinalizationAudit(
        input,
        connection,
    ) {
        assertCondition(
            input &&
            input.previousStatus === 'pending',
        );

        const complete =
            input.action ===
                'complete_property_sale' &&
            input.nextStatus === 'completed';

        const cancel =
            input.action ===
                'cancel_property_sale' &&
            input.nextStatus === 'cancelled';

        assertCondition(complete || cancel);

        const context =
            await resolveAuditContext(
                input,
                complete
                    ? OP.SALE_COMPLETE
                    : OP.SALE_CANCEL,
                connection,
            );

        normalizePublicId(input.propertyId);
        normalizePublicId(input.requestId);

        if (complete) {
            normalizePublicId(
                input.ownershipHistoryId,
            );
        } else {
            assertCondition(
                input.ownershipHistoryId === null,
            );
        }

        return persist(
            context,
            {
                action:
                    AUDIT_ACTION.STATUS_CHANGED,

                resourceType:
                    'property_sales',

                resourceId:
                    normalizePublicId(
                        input.saleId,
                    ),

                metadata: {
                    operationCode:
                        complete
                            ? 'PROPERTY_SALE_COMPLETED'
                            : 'PROPERTY_SALE_CANCELLED',

                    affectedCount: 1,
                },
            },
            connection,
        );
    }

    return Object.freeze({
        recordSaleAudit,
        recordTransferAudit,
        recordSaleFinalizationAudit,
    });
}

export const SALE_AUDIT_CAPABILITIES =
    Object.freeze({
        trustedAuditContext: true,
        administratorIdentityBinding: true,
        operationSpecificAuthorization: true,
        commercialTransactionRequired: true,
        conversionAudit: true,
        depositTransferAudit: true,
        completionAudit: true,
        cancellationAudit: true,
        explicitMetadataProjection: true,
        arbitraryMetadataAccepted: false,
        credentialLogging: false,
        proofTokenLogging: false,
        activationReady: false,
    });
