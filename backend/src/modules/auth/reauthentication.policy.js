export const REAUTHENTICATION_POLICY = Object.freeze({
    maximumAttempts: 5,
    attemptWindowSeconds: 600,
});

export const SENSITIVE_AUTH_OPERATIONS = Object.freeze({
    DISABLE_MFA: 'disable_mfa',
    REPLACE_MFA: 'replace_mfa',
    REGENERATE_RECOVERY_CODES: 'regenerate_recovery_codes',
    CHANGE_PASSWORD: 'change_password',
    CHANGE_EMAIL: 'change_email',
    REVOKE_ALL_SESSIONS: 'revoke_all_sessions',
});

export function assertSensitiveOperation(operation) {
    if (
        !Object.values(
            SENSITIVE_AUTH_OPERATIONS,
        ).includes(operation)
    ) {
        throw new TypeError(
            'Unsupported sensitive authentication operation.',
        );
    }

    return operation;
}