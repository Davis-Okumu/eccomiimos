export const AUTH_DELIVERY_CHANNELS = Object.freeze({
    EMAIL: 'email',
});

export const AUTH_DELIVERY_TYPES = Object.freeze({
    EMAIL_VERIFICATION: 'auth_email_verification',
    PASSWORD_RESET: 'auth_password_reset',
    PASSWORD_CHANGED: 'auth_password_changed',
    SECURITY_ALERT: 'auth_security_alert',
});

export const AUTH_DELIVERY_STATUS = Object.freeze({
    PENDING: 'pending',
    CANCELLED: 'cancelled',
});

export const AUTH_DELIVERY_POLICY = Object.freeze({
    payloadVersion: 1,
    maximumAttempts: 5,
    maximumPayloadBytes: 16384,
    maximumLifetimeSeconds: 86400,

    priorities: Object.freeze({
        verification: 10,
        passwordReset: 10,
        securityAlert: 20,
        passwordChanged: 20,
    }),
});

export function isAuthDeliveryType(value) {
    return Object.values(
        AUTH_DELIVERY_TYPES,
    ).includes(value);
}

export function isCredentialDeliveryType(value) {
    return [
        AUTH_DELIVERY_TYPES.EMAIL_VERIFICATION,
        AUTH_DELIVERY_TYPES.PASSWORD_RESET,
    ].includes(value);
}
