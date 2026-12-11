const VERSION_PATTERN =
    /^[A-Za-z0-9][A-Za-z0-9._-]{0,49}$/;

export const REGISTRATION_RESPONSE = Object.freeze({
    accepted: true,

    message:
        'If your registration is eligible, you can sign in and verify your email address.',
});

export function createRegistrationPolicy(
    environment,
    {
        emailVerificationRequired = false,
        emailDeliveryConfigured = false,
        minimumPasswordLength = 12,
        maximumPasswordLength = 128,
    } = {},
) {
    const termsVersion = String(
        environment.CLIENT_TERMS_VERSION ?? '',
    ).trim();

    const privacyVersion = String(
        environment.CLIENT_PRIVACY_VERSION ?? '',
    ).trim();

    const validVersions =
        VERSION_PATTERN.test(termsVersion) &&
        VERSION_PATTERN.test(privacyVersion);

    const validLimits =
        Number.isSafeInteger(
            minimumPasswordLength,
        ) &&
        Number.isSafeInteger(
            maximumPasswordLength,
        ) &&
        minimumPasswordLength > 0 &&
        maximumPasswordLength >=
            minimumPasswordLength &&
        maximumPasswordLength <= 1024;

    const enabled =
        environment.CLIENT_REGISTRATION_ENABLED ===
            'true' &&
        emailVerificationRequired === true &&
        emailDeliveryConfigured === true &&
        validVersions &&
        validLimits;

    return Object.freeze({
        enabled,

        termsVersion: enabled
            ? termsVersion
            : null,

        privacyVersion: enabled
            ? privacyVersion
            : null,

        minimumPasswordLength: validLimits
            ? minimumPasswordLength
            : null,

        maximumPasswordLength: validLimits
            ? maximumPasswordLength
            : null,

        termsPath: '/terms-and-conditions',

        privacyPath: '/privacy-policy',

        emailVerificationRequired: true,

        registrationCreatesSession: false,
    });
}

export function hasCurrentLegalAcceptance(
    input,
    policy,
) {
    return (
        policy.enabled === true &&
        input?.termsAccepted === true &&
        input?.privacyAccepted === true &&
        input.termsVersion ===
            policy.termsVersion &&
        input.privacyVersion ===
            policy.privacyVersion
    );
}

export function normalizeRegistrationRecord(
    input,
    policy,
) {
    if (!hasCurrentLegalAcceptance(input, policy)) {
        throw new TypeError(
            'Current legal consent is required.',
        );
    }

    return Object.freeze({
        firstName: input.firstName,
        lastName: input.lastName,

        email: input.email.trim().toLowerCase(),

        phone: input.phone ?? null,

        clientType: input.clientType,

        companyName:
            input.clientType === 'company'
                ? input.companyName
                : null,

        termsVersion: policy.termsVersion,

        privacyVersion: policy.privacyVersion,
    });
}