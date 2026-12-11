function present(value) {
    return typeof value === 'string' &&
        value.trim().length > 0;
}

function emailAddress(value) {
    return present(value) &&
        /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
}

/**
 * Produces a secret-free readiness projection.
 * Provider settings originate from the existing env.js config.
 */
export function inspectBusinessCommunicationConfig(config) {
    if (
        !config ||
        typeof config.email?.enabled !== 'boolean' ||
        typeof config.sms?.enabled !== 'boolean'
    ) {
        throw new TypeError(
            'Canonical communication configuration required.',
        );
    }

    const email = config.email;
    const sms = config.sms;

    const emailMissing = [];

    if (email.provider !== 'resend') {
        emailMissing.push('EMAIL_PROVIDER');
    }

    if (!emailAddress(email.fromAddress)) {
        emailMissing.push('EMAIL_FROM_ADDRESS');
    }

    if (!present(email.resend?.apiKey)) {
        emailMissing.push('RESEND_API_KEY');
    }

    const smsMissing = [];

    if (sms.provider !== 'africas-talking') {
        smsMissing.push('SMS_PROVIDER');
    }

    if (
        !['sandbox', 'production'].includes(
            sms.africasTalking?.environment,
        )
    ) {
        smsMissing.push('AT_ENVIRONMENT');
    }

    if (!present(sms.africasTalking?.username)) {
        smsMissing.push('AT_USERNAME');
    }

    if (!present(sms.africasTalking?.apiKey)) {
        smsMissing.push('AT_API_KEY');
    }

    function capability(enabled, provider, missing) {
        return Object.freeze({
            configured: missing.length === 0,
            requested: enabled,
            provider,

            configurationValid:
                !enabled || missing.length === 0,

            missingSettings: Object.freeze([...missing]),

            // Configuration cannot override the existing
            // domain authorization and delivery gates.
            available: false,
            deliveryAuthorized: false,
            reason: !enabled
                ? 'CHANNEL_DISABLED'
                : missing.length
                    ? 'CHANNEL_CONFIGURATION_INCOMPLETE'
                    : 'DELIVERY_AUTHORIZATION_LOCKED',
        });
    }

    return Object.freeze({
        email: capability(
            email.enabled,
            'resend',
            emailMissing,
        ),

        sms: capability(
            sms.enabled,
            'africas-talking',
            smsMissing,
        ),

        externalDeliveryAvailable: false,
        credentialValuesExposed: false,
        providerRequestsPerformed: false,
    });
}