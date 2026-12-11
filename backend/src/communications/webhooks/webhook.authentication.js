import {
    normalizeWebhookAccount,
    copyWebhookPayload,
    normalizeWebhookHeaders,
    assertWebhookRecord,
    assertFreshWebhookTimestamp,
    assertWebhookActivationAllowed,
} from './webhook.policy.js';

const authenticatedRequests = new WeakMap();

export function createWebhookAuthenticationService({
    account,
    verifySignature,
}) {
    const identity = normalizeWebhookAccount(account);

    if (typeof verifySignature !== 'function') {
        throw new TypeError('Webhook signature verifier required.');
    }

    async function authenticate(input) {
        assertWebhookActivationAllowed();

        assertWebhookRecord(input, [
            'rawBody',
            'headers',
            'requestUrl',
        ]);

        const rawBody = copyWebhookPayload(input.rawBody);
        const headers = normalizeWebhookHeaders(input.headers);

        try {
            const result = await verifySignature({
                account: identity,
                rawBody: Buffer.from(rawBody),
                headers,
                requestUrl: input.requestUrl,
            });

            assertWebhookRecord(result, [
                'verified',
                'signedAt',
            ]);

            if (result.verified !== true) {
                throw new Error('Webhook authentication failed.');
            }

            const signedAt = assertFreshWebhookTimestamp(
                result.signedAt,
            );

            const proof = Object.freeze({
                account: identity,
                signedAt,
                authenticatedAt: new Date().toISOString(),
            });

            authenticatedRequests.set(
                proof,
                Buffer.from(rawBody),
            );

            return proof;
        } finally {
            rawBody.fill(0);
        }
    }

    return Object.freeze({ authenticate });
}

export function consumeAuthenticatedWebhook(proof) {
    const rawBody = authenticatedRequests.get(proof);

    if (!rawBody) {
        throw new Error('Authenticated webhook proof required.');
    }

    authenticatedRequests.delete(proof);

    return rawBody;
}

export function getWebhookAuthenticationCapabilities() {
    return Object.freeze({
        providerAccountBinding: true,
        rawPayloadVerificationContract: true,
        signedTimestampValidation: true,
        singleUseAuthenticationProof: true,
        concreteProviderVerification: false,
        runtimeVerified: false,
        activationReady: false,
    });
}
