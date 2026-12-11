import {
    createRecipientFingerprintService,
} from './recipient-fingerprint.service.js';

export const FINGERPRINT_KEY_POLICY = Object.freeze({
    environmentVariable:
        'COMMUNICATION_RECIPIENT_FINGERPRINT_SECRET',

    fingerprintVersion: 1,
    secretBytes: 64,
    secretHexLength: 128,

    dedicatedSecretRequired: true,
    automaticGenerationAllowed: false,
    encryptionKeyReuseAllowed: false,
    silentRotationAllowed: false,
    rotationSupported: false,
    persistentKeyVerificationReady: false,
    deliveryEnabled: false,
});

export function assertFingerprintSecret(secret) {
    if (
        typeof secret !== 'string' ||
        !/^[a-fA-F0-9]{128}$/.test(secret)
    ) {
        throw new TypeError(
            'Invalid communication fingerprint secret.',
        );
    }

    if (/^([a-fA-F0-9])\1{127}$/i.test(secret)) {
        throw new TypeError(
            'Invalid communication fingerprint secret.',
        );
    }

    return secret.toLowerCase();
}

export function readFingerprintSecret(
    environment = process.env,
) {
    return assertFingerprintSecret(
        environment[
            FINGERPRINT_KEY_POLICY.environmentVariable
        ],
    );
}

export function createConfiguredFingerprintService(
    environment = process.env,
) {
    return createRecipientFingerprintService({
        secret: readFingerprintSecret(environment),
    });
}

export function assertFingerprintRotationAllowed() {
    throw new Error(
        'Fingerprint key rotation is not supported.',
    );
}

export function assertFingerprintActivationAllowed() {
    throw new Error(
        'Persistent fingerprint key verification is unavailable.',
    );
}

export function getFingerprintKeyCapabilities() {
    return Object.freeze({
        dedicatedSecretConfiguration: true,
        secretFormatValidation: true,
        automaticSecretGeneration: false,
        persistentKeyVerification: false,
        rotationSupported: false,
        activationAllowed: false,
    });
}
