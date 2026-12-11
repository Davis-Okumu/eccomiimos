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
} from './commercial.policy.js';

import {
    assertCommercialTransaction,
} from './commercial.transaction.js';

const ACTIONS = Object.freeze({
    approved: Object.freeze({
        action: 'approve',
        operationCode: 'CLEARANCE_APPROVED',
    }),

    revoked: Object.freeze({
        action: 'update',
        operationCode: 'CLEARANCE_REVOKED',
    }),
});

export async function recordClearanceAudit({
    actor,
    evidenceId,
    action,
}, connection) {
    assertCommercialTransaction(connection);

    if (
        !actor ||
        !Object.hasOwn(ACTIONS, action)
    ) {
        throw new AuthorizationError();
    }

    const context =
        assertAuditContext(actor.auditContext);

    /*
     * Actor binding is established by the administrative
     * authorization dependency before this adapter is called.
     */
    normalizeDatabaseId(actor.administratorId);

    const event = ACTIONS[action];

    const result = await recordTrustedAuditEvent(
        context,
        {
            action: event.action,

            resourceType:
                'commercial_clearance_evidence',

            resourceId:
                normalizePublicId(evidenceId),

            outcome: 'success',

            severity: 'info',

            metadata: {
                operationCode:
                    event.operationCode,

                affectedCount: 1,
            },
        },
        connection,
    );

    if (result?.affectedRows !== 1) {
        throw new Error(
            'Clearance audit persistence failed.',
        );
    }

    return result;
}

export const CLEARANCE_AUDIT_CAPABILITIES =
    Object.freeze({
        trustedAuditContextRequired: true,
        originatingTransactionRequired: true,
        approvalAudit: true,
        revocationAudit: true,
        evidenceContentLogged: false,
        proofTokenLogged: false,
        activationReady: false,
    });
