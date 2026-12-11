import {
    AUDIT_ACTION,
    AUDIT_OUTCOME,
    AUDIT_SEVERITY,
} from '../../constants/audit.constants.js';

import {
    SECURITY_EVENT_TYPE,
} from '../audit/security-event.policy.js';

import {
    assertAuditAction,
    assertAuditOutcome,
    assertAuditSeverity,
} from '../audit/audit.policy.js';

import {
    assertSecurityEventType,
} from '../audit/security-event.policy.js';

/**
 * Shared authentication recording operations.
 *
 * These identifiers describe internal business events.
 * They are not accepted directly from HTTP request input.
 *
 * Both administrator and client authentication services
 * use the same operation catalogue.
 */
export const AUTH_EVENT_OPERATION = Object.freeze({
    LOGIN_COMPLETED: 'LOGIN_COMPLETED',
    LOGIN_FAILED: 'LOGIN_FAILED',
    ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
    LOGOUT: 'LOGOUT',
    SESSION_REVOKED: 'SESSION_REVOKED',
    PASSWORD_CHANGED: 'PASSWORD_CHANGED',
    PASSWORD_RESET_COMPLETED: 'PASSWORD_RESET_COMPLETED',
    PASSWORD_RESET_ABUSE: 'PASSWORD_RESET_ABUSE',
    EMAIL_VERIFIED: 'EMAIL_VERIFIED',
    MFA_ENROLLMENT_STARTED: 'MFA_ENROLLMENT_STARTED',
    MFA_ENABLED: 'MFA_ENABLED',
    MFA_FAILED: 'MFA_FAILED',
    MFA_REPLAY: 'MFA_REPLAY',
    MFA_DISABLED: 'MFA_DISABLED',
    MFA_REPLACED: 'MFA_REPLACED',
    RECOVERY_CODES_REGENERATED: 'RECOVERY_CODES_REGENERATED',
    REAUTHENTICATION_FAILED: 'REAUTHENTICATION_FAILED',
});

/**
 * Authentication recording integration constraints.
 *
 * This policy performs classification only.
 * It does not authenticate users, issue sessions,
 * open transactions or persist database records.
 */
export const AUTH_EVENT_POLICY = Object.freeze({
    supportsAdministrators: true,
    supportsClients: true,
    supportsPreAuthenticationEvents: true,

    requireTrustedContextWhereAvailable: true,
    allowInternalLegacyIdentity: true,

    preserveTransactionExecutor: true,
    createIndependentTransactions: false,

    preserveFailedAttemptPersistence: true,
    requireCompletedAuthenticationForLogin: true,
    requireConfirmedEvidenceForMfaReplay: true,

    preventDuplicateRecording: true,

    allowCallerDefinedEventTypes: false,
    allowCallerDefinedSeverity: false,
    allowCallerDefinedReasonCodes: false,

    allowRawRequestBodies: false,
    allowRawRequestHeaders: false,
    allowCredentials: false,
    allowAuthenticationSecrets: false,
    allowArbitraryMetadata: false,
});

function createDefinition({
    auditAction = null,
    securityEventType = null,
    auditOutcome = AUDIT_OUTCOME.SUCCESS,
    auditSeverity = AUDIT_SEVERITY.INFO,
    reasonCode,
}) {
    if (
        auditAction === null &&
        securityEventType === null
    ) {
        throw new TypeError(
            'Authentication event requires a recording destination.',
        );
    }

    if (
        typeof reasonCode !== 'string' ||
        !/^[A-Z][A-Z0-9_]{0,99}$/.test(reasonCode)
    ) {
        throw new TypeError(
            'Invalid authentication event reason code.',
        );
    }

    return Object.freeze({
        auditAction: auditAction === null
            ? null
            : assertAuditAction(auditAction),

        securityEventType: securityEventType === null
            ? null
            : assertSecurityEventType(securityEventType),

        auditOutcome: auditAction === null
            ? null
            : assertAuditOutcome(auditOutcome),

        auditSeverity: auditAction === null
            ? null
            : assertAuditSeverity(auditSeverity),

        reasonCode,

        recordAudit: auditAction !== null,
        recordSecurityEvent: securityEventType !== null,
    });
}

/**
 * Authoritative authentication event classifications.
 *
 * Security event severity is intentionally not duplicated
 * here. The existing security event recorder derives it
 * from its authoritative security severity catalogue.
 */
const EVENT_DEFINITIONS = Object.freeze({
    [AUTH_EVENT_OPERATION.LOGIN_COMPLETED]:
        createDefinition({
            auditAction: AUDIT_ACTION.LOGIN,
            reasonCode: 'LOGIN_COMPLETED',
        }),

    [AUTH_EVENT_OPERATION.LOGIN_FAILED]:
        createDefinition({
            securityEventType:
                SECURITY_EVENT_TYPE.AUTHENTICATION_FAILED,
            reasonCode: 'LOGIN_FAILED',
        }),

    [AUTH_EVENT_OPERATION.ACCOUNT_LOCKED]:
        createDefinition({
            securityEventType:
                SECURITY_EVENT_TYPE.ACCOUNT_LOCKED,
            reasonCode: 'ACCOUNT_LOCKED',
        }),

    [AUTH_EVENT_OPERATION.LOGOUT]:
        createDefinition({
            auditAction: AUDIT_ACTION.LOGOUT,
            reasonCode: 'LOGOUT',
        }),

    [AUTH_EVENT_OPERATION.SESSION_REVOKED]:
        createDefinition({
            auditAction: AUDIT_ACTION.SESSION_REVOKED,
            securityEventType:
                SECURITY_EVENT_TYPE.SESSION_REVOKED,
            reasonCode: 'SESSION_REVOKED',
        }),

    [AUTH_EVENT_OPERATION.PASSWORD_CHANGED]:
        createDefinition({
            auditAction: AUDIT_ACTION.PASSWORD_CHANGE,
            reasonCode: 'PASSWORD_CHANGED',
        }),

    [AUTH_EVENT_OPERATION.PASSWORD_RESET_COMPLETED]:
        createDefinition({
            auditAction: AUDIT_ACTION.PASSWORD_RESET,
            reasonCode: 'PASSWORD_RESET_COMPLETED',
        }),

    [AUTH_EVENT_OPERATION.PASSWORD_RESET_ABUSE]:
        createDefinition({
            securityEventType:
                SECURITY_EVENT_TYPE.PASSWORD_RESET_ABUSE,
            reasonCode: 'PASSWORD_RESET_ABUSE',
        }),

    [AUTH_EVENT_OPERATION.EMAIL_VERIFIED]:
        createDefinition({
            auditAction: AUDIT_ACTION.UPDATE,
            reasonCode: 'EMAIL_VERIFIED',
        }),

    [AUTH_EVENT_OPERATION.MFA_ENROLLMENT_STARTED]:
        createDefinition({
            auditAction: AUDIT_ACTION.UPDATE,
            reasonCode: 'MFA_ENROLLMENT_STARTED',
        }),

    [AUTH_EVENT_OPERATION.MFA_ENABLED]:
        createDefinition({
            auditAction: AUDIT_ACTION.MFA_ENABLED,
            reasonCode: 'MFA_ENABLED',
        }),

    [AUTH_EVENT_OPERATION.MFA_FAILED]:
        createDefinition({
            securityEventType:
                SECURITY_EVENT_TYPE.MFA_FAILED,
            reasonCode: 'MFA_FAILED',
        }),

    [AUTH_EVENT_OPERATION.MFA_REPLAY]:
        createDefinition({
            securityEventType:
                SECURITY_EVENT_TYPE.MFA_REPLAY_DETECTED,
            reasonCode: 'MFA_REPLAY',
        }),

    [AUTH_EVENT_OPERATION.MFA_DISABLED]:
        createDefinition({
            auditAction: AUDIT_ACTION.MFA_DISABLED,
            reasonCode: 'MFA_DISABLED',
        }),

    [AUTH_EVENT_OPERATION.MFA_REPLACED]:
        createDefinition({
            auditAction: AUDIT_ACTION.UPDATE,
            reasonCode: 'MFA_REPLACED',
        }),

    [AUTH_EVENT_OPERATION.RECOVERY_CODES_REGENERATED]:
        createDefinition({
            auditAction: AUDIT_ACTION.UPDATE,
            reasonCode: 'RECOVERY_CODES_REGENERATED',
        }),

    [AUTH_EVENT_OPERATION.REAUTHENTICATION_FAILED]:
        createDefinition({
            securityEventType:
                SECURITY_EVENT_TYPE.AUTHENTICATION_FAILED,
            reasonCode: 'REAUTHENTICATION_FAILED',
        }),
});

/**
 * Reject unknown operation identifiers.
 *
 * Own-property validation prevents inherited object
 * properties from being treated as event definitions.
 */
export function assertAuthEventOperation(operation) {
    if (
        typeof operation !== 'string' ||
        !Object.hasOwn(EVENT_DEFINITIONS, operation)
    ) {
        throw new TypeError(
            'Unsupported authentication event operation.',
        );
    }

    return operation;
}

/**
 * Return an immutable event classification.
 */
export function getAuthEventDefinition(operation) {
    return EVENT_DEFINITIONS[
        assertAuthEventOperation(operation)
    ];
}

/**
 * Return the complete immutable operation catalogue.
 */
export function listAuthEventOperations() {
    return Object.freeze(
        Object.keys(EVENT_DEFINITIONS),
    );
}
