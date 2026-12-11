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
} from './commercial.policy.js';

const PROOF_AUDIT_EVENTS = Object.freeze({
    issued: Object.freeze({
        action: AUDIT_ACTION.CREATE,
        operationCode: 'COMMERCIAL_PROOF_ISSUED',
    }),

    consumed: Object.freeze({
        action: AUDIT_ACTION.UPDATE,
        operationCode: 'COMMERCIAL_PROOF_CONSUMED',
    }),

    revoked: Object.freeze({
        action: AUDIT_ACTION.UPDATE,
        operationCode: 'COMMERCIAL_PROOF_REVOKED',
    }),
});

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'Originating transaction required.',
        );
    }
}

export async function recordCommercialProofAudit({
    auditContext,
    action,
    proofId,
}, connection) {
    requireTransaction(connection);

    const trustedContext =
        assertAuditContext(auditContext);

    if (
        trustedContext.actorType !== 'admin' ||
        trustedContext.source !== 'http'
    ) {
        throw new AuthorizationError();
    }

    normalizeDatabaseId(
        trustedContext.administratorId,
    );

    if (
        typeof action !== 'string' ||
        !Object.hasOwn(PROOF_AUDIT_EVENTS, action)
    ) {
        throw new TypeError(
            'Unsupported commercial proof audit event.',
        );
    }

    const event = PROOF_AUDIT_EVENTS[action];

    const result = await recordTrustedAuditEvent(
        trustedContext,
        {
            action: event.action,

            resourceType:
                'commercial_authorization_proofs',

            resourceId:
                normalizePublicId(proofId),

            outcome:
                AUDIT_OUTCOME.SUCCESS,

            severity:
                AUDIT_SEVERITY.INFO,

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
            'Commercial proof audit persistence failed.',
        );
    }

    return result;
}

export const COMMERCIAL_PROOF_AUDIT_CAPABILITIES =
    Object.freeze({
        trustedAuditContextRequired: true,
        administratorActorRequired: true,
        authenticatedHttpSourceRequired: true,
        proofIssuanceAudit: true,
        proofConsumptionAudit: true,
        individualProofRevocationAudit: true,
        transactionBoundPersistence: true,
        canonicalAuditActions: true,
        explicitMetadataProjection: true,
        plaintextProofTokenLogging: false,
        credentialLogging: false,
        mutationIntentLogging: false,
        arbitraryMetadataAccepted: false,
        activationReady: false,
    });
