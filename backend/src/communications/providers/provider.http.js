import {
    assertDeliveryActivationAllowed,
} from '../delivery/delivery.policy.js';

const ALLOWED_ENDPOINTS = new Set([
    'https://api.resend.com/emails',
    'https://api.africastalking.com/version1/messaging',
    'https://api.sandbox.africastalking.com/version1/messaging',
]);

const MAX_RESPONSE_BYTES = 65536;

export function assertProviderSecret(value) {
    if (
        typeof value !== 'string' ||
        value.length < 8 ||
        value.length > 4096 ||
        /[\r\n\0]/.test(value)
    ) {
        throw new TypeError(
            'Invalid provider credential.',
        );
    }

    return value;
}

export function normalizeProviderTimeout(
    value = 15000,
) {
    if (
        !Number.isInteger(value) ||
        value < 1000 ||
        value > 30000
    ) {
        throw new TypeError(
            'Invalid provider timeout.',
        );
    }

    return value;
}

async function readBoundedJson(response) {
    const declaredLength =
        response.headers.get('content-length');

    if (
        declaredLength !== null &&
        Number(declaredLength) > MAX_RESPONSE_BYTES
    ) {
        await response.body?.cancel();

        throw new Error(
            'Provider response exceeds permitted size.',
        );
    }

    if (!response.body) {
        throw new Error(
            'Provider response body unavailable.',
        );
    }

    const reader = response.body.getReader();

    const chunks = [];

    let total = 0;

    try {
        while (true) {
            const { done, value } =
                await reader.read();

            if (done) {
                break;
            }

            total += value.byteLength;

            if (total > MAX_RESPONSE_BYTES) {
                await reader.cancel();

                throw new Error(
                    'Provider response exceeds permitted size.',
                );
            }

            chunks.push(Buffer.from(value));
        }

        return JSON.parse(
            Buffer.concat(chunks).toString('utf8'),
        );
    } finally {
        reader.releaseLock();
    }
}

/**
 * Internal HTTP boundary.
 *
 * No caller-controlled endpoint, redirects,
 * response logging or automatic HTTP retries.
 */
export async function requestProviderJson({
    endpoint,
    headers,
    body,
    timeoutMs = 15000,
    signal,
}) {
    assertDeliveryActivationAllowed();

    if (!ALLOWED_ENDPOINTS.has(endpoint)) {
        throw new TypeError(
            'Provider endpoint is not permitted.',
        );
    }

    const timeout =
        normalizeProviderTimeout(timeoutMs);

    const timeoutSignal =
        AbortSignal.timeout(timeout);

    const requestSignal = signal
        ? AbortSignal.any([
            signal,
            timeoutSignal,
        ])
        : timeoutSignal;

    try {
        const response = await fetch(endpoint, {
            method: 'POST',
            headers,
            body,
            signal: requestSignal,
            redirect: 'error',
            cache: 'no-store',
        });

        const data =
            await readBoundedJson(response);

        return Object.freeze({
            received: true,
            ok: response.ok,
            status: response.status,
            data,
        });
    } catch {
        /*
         * A timeout, connection failure or malformed
         * response does not prove non-delivery.
         */
        return Object.freeze({
            received: false,
            ok: false,
            status: null,
            data: null,
        });
    }
}