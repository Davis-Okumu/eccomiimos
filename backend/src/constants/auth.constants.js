export const AUTH_ACTOR_TYPE = Object.freeze({
    ADMIN: 'admin',
    CLIENT: 'client',
    SYSTEM: 'system',
});

export const ACCOUNT_STATUS = Object.freeze({
    PENDING: 'pending',
    ACTIVE: 'active',
    INACTIVE: 'inactive',
    SUSPENDED: 'suspended',
    ARCHIVED: 'archived',
});

export const SESSION_STATUS = Object.freeze({
    ACTIVE: 'active',
    EXPIRED: 'expired',
    REVOKED: 'revoked',
});

export const AUTH_CODE_PURPOSE = Object.freeze({
    EMAIL_VERIFICATION: 'email_verification',
    PHONE_VERIFICATION: 'phone_verification',
    LOGIN_VERIFICATION: 'login_verification',
    PASSWORD_RESET: 'password_reset',
});

export const AUTH_CODE_STATUS = Object.freeze({
    PENDING: 'pending',
    CONSUMED: 'consumed',
    EXPIRED: 'expired',
    REVOKED: 'revoked',
});

export const MFA_METHOD = Object.freeze({
    TOTP: 'totp',
    RECOVERY_CODE: 'recovery_code',
});

export const PASSWORD_ALGORITHM = 'argon2id';

export const SESSION_TOKEN_BYTES = 32;

export const RESET_TOKEN_BYTES = 32;

export const AUTH_CODE_LENGTH = 6;

export const SESSION_REVOCATION_REASON = Object.freeze({
    LOGOUT: 'logout',
    PASSWORD_CHANGED: 'password_changed',
    PASSWORD_RESET: 'password_reset',
    ACCOUNT_SUSPENDED: 'account_suspended',
    ADMIN_REVOKED: 'admin_revoked',
    SESSION_LIMIT: 'session_limit',
    SECURITY_EVENT: 'security_event',
});
