import axios from 'axios';

import {
    appConfig,
} from '../../config/app.config.js';

import {
    isAuthenticationEnabled,
    authenticationController,
} from './auth.runtime.js';

const client = axios.create({
    baseURL: appConfig.apiBaseUrl,
    timeout: 20000,
    withCredentials: true,
    headers: {
        Accept: 'application/json',
    },
});

const VERSION_PATTERN =
    /^[A-Za-z0-9][A-Za-z0-9._-]{0,49}$/;

function requireAvailability() {
    if (
        !isAuthenticationEnabled() ||
        authenticationController
            .getSnapshot().status !== 'anonymous'
    ) {
        throw new Error(
            'REGISTRATION_UNAVAILABLE',
        );
    }
}

function unwrap(response) {
    const envelope = response?.data;

    if (
        envelope?.success !== true ||
        !envelope.data ||
        typeof envelope.data !== 'object'
    ) {
        throw new Error(
            'INVALID_REGISTRATION_RESPONSE',
        );
    }

    return envelope.data;
}

export async function loadRegistrationPolicy(signal) {
    requireAvailability();

    try {
        const policy = unwrap(
            await client.get(
                '/client/auth/registration-policy',
                { signal },
            ),
        );

        if (policy.enabled !== true) {
            return { enabled: false };
        }

        if (
            !VERSION_PATTERN.test(
                policy.termsVersion ?? '',
            ) ||
            !VERSION_PATTERN.test(
                policy.privacyVersion ?? '',
            ) ||
            policy.termsPath !==
                '/terms-and-conditions' ||
            policy.privacyPath !==
                '/privacy-policy' ||
            policy.emailVerificationRequired !==
                true ||
            policy.registrationCreatesSession !==
                false ||
            !Number.isSafeInteger(
                policy.minimumPasswordLength,
            ) ||
            !Number.isSafeInteger(
                policy.maximumPasswordLength,
            ) ||
            policy.minimumPasswordLength < 1 ||
            policy.maximumPasswordLength <
                policy.minimumPasswordLength ||
            policy.maximumPasswordLength > 1024
        ) {
            throw new Error(
                'INVALID_REGISTRATION_POLICY',
            );
        }

        return Object.freeze({
            enabled: true,

            termsVersion: policy.termsVersion,

            privacyVersion:
                policy.privacyVersion,

            minimumPasswordLength:
                policy.minimumPasswordLength,

            maximumPasswordLength:
                policy.maximumPasswordLength,

            termsPath: policy.termsPath,

            privacyPath: policy.privacyPath,
        });
    } catch {
        throw new Error(
            'REGISTRATION_POLICY_UNAVAILABLE',
        );
    }
}

export async function submitRegistration({
    input,
    policy,
}) {
    requireAvailability();

    if (
        policy?.enabled !== true ||
        input.termsAccepted !== true ||
        input.privacyAccepted !== true
    ) {
        throw new Error(
            'REGISTRATION_CONSENT_REQUIRED',
        );
    }

    if (
        !['individual', 'company'].includes(
            input.clientType,
        )
    ) {
        throw new Error(
            'INVALID_CUSTOMER_TYPE',
        );
    }

    const payload = {
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email,
        password: input.password,

        clientType: input.clientType,

        ...(input.phone
            ? { phone: input.phone }
            : {}),

        ...(input.clientType === 'company'
            ? { companyName: input.companyName }
            : {}),

        termsAccepted: true,
        privacyAccepted: true,

        termsVersion: policy.termsVersion,

        privacyVersion: policy.privacyVersion,
    };

    try {
        const data = unwrap(
            await client.post(
                '/client/auth/register',
                payload,
                {
                    headers: {
                        'Content-Type':
                            'application/json',
                    },
                },
            ),
        );

        if (data.accepted !== true) {
            throw new Error(
                'REGISTRATION_NOT_CONFIRMED',
            );
        }

        return {
            accepted: true,
        };
    } catch (error) {
        const status =
            error?.response?.status ?? null;

        const safeError = new Error(
            'REGISTRATION_REQUEST_FAILED',
        );

        safeError.status = status;

        throw safeError;
    }
}