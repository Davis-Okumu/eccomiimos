export const AUDIT_ACTION = Object.freeze({
    CREATE: 'create',
    READ: 'read',
    OUTBOX_INSPECTION: 'outbox_inspection',
    UPDATE: 'update',
    DELETE: 'delete',
    ARCHIVE: 'archive',
    RESTORE: 'restore',
    LOGIN: 'login',
    LOGIN_FAILED: 'login_failed',
    LOGOUT: 'logout',
    PASSWORD_CHANGE: 'password_change',
    PASSWORD_RESET: 'password_reset',
    MFA_ENABLED: 'mfa_enabled',
    MFA_DISABLED: 'mfa_disabled',
    SESSION_REVOKED: 'session_revoked',
    ROLE_ASSIGNED: 'role_assigned',
    PERMISSION_CHANGED: 'permission_changed',
    STATUS_CHANGED: 'status_changed',
    APPROVE: 'approve',
    REJECT: 'reject',
    PUBLISH: 'publish',
    UNPUBLISH: 'unpublish',
    EXPORT: 'export',
    DOWNLOAD: 'download',
    PAYMENT_VERIFIED: 'payment_verified',
    REFUND: 'refund',
    SETTINGS_CHANGED: 'settings_changed',
});

export const AUDIT_ACTOR_TYPE = Object.freeze({
    ADMIN: 'admin',
    CLIENT: 'client',
    SYSTEM: 'system',
    ANONYMOUS: 'anonymous',
});

export const AUDIT_SEVERITY = Object.freeze({
    INFO: 'info',
    WARNING: 'warning',
    ERROR: 'error',
    CRITICAL: 'critical',
});

export const AUDIT_OUTCOME = Object.freeze({
    SUCCESS: 'success',
    FAILURE: 'failure',
    DENIED: 'denied',
});

export const AUDIT_SENSITIVE_FIELDS = Object.freeze([
    'password',
    'passwordHash',
    'password_hash',
    'token',
    'tokenHash',
    'token_hash',
    'secret',
    'apiKey',
    'api_key',
    'authorization',
    'cookie',
    'set-cookie',
    'recoveryCode',
    'recovery_code',
    'mfaSecret',
    'mfa_secret',
    'csrfToken',
    'csrf_token',
    'consumerSecret',
    'passkey',
    'encryptionKey',
]);
