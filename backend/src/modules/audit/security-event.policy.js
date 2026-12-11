export const SECURITY_EVENT_TYPE = Object.freeze({
    AUTHENTICATION_FAILED: 'authentication_failed',
    ACCOUNT_LOCKED: 'account_locked',
    ACCESS_DENIED: 'access_denied',
    CSRF_REJECTED: 'csrf_rejected',
    ORIGIN_REJECTED: 'origin_rejected',
    RATE_LIMIT_EXCEEDED: 'rate_limit_exceeded',
    MFA_FAILED: 'mfa_failed',
    MFA_REPLAY_DETECTED: 'mfa_replay_detected',
    SESSION_REVOKED: 'session_revoked',
    INVALID_SESSION: 'invalid_session',
    PASSWORD_RESET_ABUSE: 'password_reset_abuse',
    PRIVILEGE_ESCALATION_DENIED:
        'privilege_escalation_denied',
    SUSPICIOUS_UPLOAD: 'suspicious_upload',
    WEBHOOK_VERIFICATION_FAILED:
        'webhook_verification_failed',
    DATA_ACCESS_VIOLATION: 'data_access_violation',
    AUDIT_INTEGRITY_FAILURE: 'audit_integrity_failure',
    INTEGRATION_SECURITY_FAILURE:
        'integration_security_failure',
});

export const SECURITY_EVENT_SEVERITY = Object.freeze({
    authentication_failed: 'warning',
    account_locked: 'warning',
    access_denied: 'warning',
    csrf_rejected: 'warning',
    origin_rejected: 'warning',
    rate_limit_exceeded: 'warning',
    mfa_failed: 'warning',
    mfa_replay_detected: 'error',
    session_revoked: 'info',
    invalid_session: 'warning',
    password_reset_abuse: 'error',
    privilege_escalation_denied: 'error',
    suspicious_upload: 'error',
    webhook_verification_failed: 'warning',
    data_access_violation: 'error',
    audit_integrity_failure: 'critical',
    integration_security_failure: 'error',
});

export const SECURITY_EVENT_POLICY = Object.freeze({
    administratorManagementOnly: true,
    allowClientManagement: false,
    allowPublicManagement: false,
    allowEventDeletion: false,
    allowEventResolution: true,
    requireResolutionAudit: true,
    requireResolutionPermission: true,
    requireTrustedActorContext: true,
    maximumPageSize: 100,
});

export function assertSecurityEventType(eventType) {
    if (
        !Object.values(
            SECURITY_EVENT_TYPE,
        ).includes(eventType)
    ) {
        throw new TypeError('Invalid security event type.');
    }

    return eventType;
}

export function getSecurityEventSeverity(eventType) {
    assertSecurityEventType(eventType);

    return SECURITY_EVENT_SEVERITY[eventType];
}

export function assertSecurityEventResolvable(event) {
    if (
        !event ||
        !Object.hasOwn(event, 'resolved_at')
    ) {
        throw new TypeError('Invalid security event.');
    }

    if (event.resolved_at !== null) {
        throw new Error('Security event already resolved.');
    }

    return event;
}
