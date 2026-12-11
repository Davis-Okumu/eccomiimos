import {
    createHmac,
    timingSafeEqual,
} from 'node:crypto';

import {
    withTransaction,
} from '../../database/transaction.js';

import {
    assertFingerprintSecret,
    readFingerprintSecret,
} from './fingerprint-key.policy.js';

import {
    findFingerprintKeyIdentity,
    hasExistingFingerprintRecords,
    insertFingerprintKeyIdentity,
} from './fingerprint-key.repository.js';

import {
    createRecipientFingerprintService,
} from './recipient-fingerprint.service.js';

const VERSION = 1;

const VERIFIER_CONTEXT =
    'eccomiimos:communications:fingerprint-key-verifier:v1';

function createVerifier(secret) {
    const root = Buffer.from(
        assertFingerprintSecret(secret),
        'hex',
    );

    try {
        return createHmac('sha256', root)
            .update(VERIFIER_CONTEXT, 'utf8')
            .digest('hex');
    }
    finally {
        root.fill(0);
    }
}

function assertMatchingVerifier(expected, stored) {
    if (
        typeof expected !== 'string' ||
        typeof stored !== 'string' ||
        !/^[a-f0-9]{64}$/.test(expected) ||
        !/^[a-f0-9]{64}$/.test(stored)
    ) {
        throw new Error(
            'Invalid fingerprint key identity.',
        );
    }

    const expectedBytes = Buffer.from(expected, 'hex');
    const storedBytes = Buffer.from(stored, 'hex');

    try {
        if (!timingSafeEqual(expectedBytes, storedBytes)) {
            throw new Error(
                'Configured fingerprint key does not match its registered identity.',
            );
        }
    }
    finally {
        expectedBytes.fill(0);
        storedBytes.fill(0);
    }
}

export function createPersistentFingerprintService({
    secret,
}) {
    const normalizedSecret =
        assertFingerprintSecret(secret);

    const verifier = createVerifier(normalizedSecret);

    const fingerprints =
        createRecipientFingerprintService({
            secret: normalizedSecret,
        });

    /**
     * Verify the configured key against the database.
     *
     * Missing identities are rejected.
     * This operation never registers or replaces a key.
     */
    async function assertRegisteredKey(connection) {
        const identity = await findFingerprintKeyIdentity(
            VERSION,
            connection,
            { lock: true },
        );

        if (!identity) {
            throw new Error(
                'Fingerprint key identity has not been provisioned.',
            );
        }

        assertMatchingVerifier(
            verifier,
            identity.verifier,
        );

        return Object.freeze({
            verified: true,
            fingerprintVersion: VERSION,
        });
    }

    /**
     * Explicit first-time provisioning.
     *
     * Intended only for a future controlled deployment command.
     * Never invoke automatically from request handlers.
     *
     * Requires an unused fingerprint store.
     */
    async function provisionInitialKeyIdentity() {
        return withTransaction(async (connection) => {
            const existing =
                await findFingerprintKeyIdentity(
                    VERSION,
                    connection,
                    { lock: true },
                );

            if (existing) {
                assertMatchingVerifier(
                    verifier,
                    existing.verifier,
                );

                return Object.freeze({
                    registered: true,
                    created: false,
                    fingerprintVersion: VERSION,
                });
            }

            if (
                await hasExistingFingerprintRecords(
                    connection,
                )
            ) {
                throw new Error(
                    'Existing fingerprint records require controlled key reconciliation.',
                );
            }

            await insertFingerprintKeyIdentity(
                {
                    version: VERSION,
                    verifier,
                },
                connection,
            );

            await assertRegisteredKey(connection);

            return Object.freeze({
                registered: true,
                created: true,
                fingerprintVersion: VERSION,
            });
        });
    }

    /**
     * Fingerprinting is permitted only after persistent
     * key identity verification on the supplied transaction.
     */
    async function fingerprintVerifiedRecipient(
        input,
        connection,
    ) {
        await assertRegisteredKey(connection);

        return fingerprints.fingerprint(input);
    }

    function verifyConfiguredKey() {
        return withTransaction(
            assertRegisteredKey,
        );
    }

    function getCapabilities() {
        return Object.freeze({
            persistentKeyVerification: true,
            explicitInitialProvisioning: true,
            automaticProvisioning: false,
            silentKeyReplacement: false,
            keyRotationSupported: false,
            rawSecretPersistence: false,
            deliveryEnabled: false,
        });
    }

    return Object.freeze({
        assertRegisteredKey,
        provisionInitialKeyIdentity,
        fingerprintVerifiedRecipient,
        verifyConfiguredKey,
        getCapabilities,
    });
}

export function createConfiguredPersistentFingerprintService(
    environment = process.env,
) {
    return createPersistentFingerprintService({
        secret: readFingerprintSecret(environment),
    });
}
