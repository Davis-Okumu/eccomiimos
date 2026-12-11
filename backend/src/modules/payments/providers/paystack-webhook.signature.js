import {
    createHmac,
    timingSafeEqual,
} from 'node:crypto';

const MAX_BODY_BYTES = 262144;
const MAX_HEADER_LENGTH = 4096;
const MAX_SIGNATURES = 16;
const TIMESTAMP_TOLERANCE_SECONDS = 300;

function validBody(rawBody) {
    return (
        Buffer.isBuffer(rawBody) &&
        rawBody.length > 0 &&
        rawBody.length <= MAX_BODY_BYTES
    );
}

function verifyLegacy({
    rawBody,
    signature,
    secretKey,
}) {
    if (
        typeof signature !== 'string' ||
        !/^[a-f0-9]{128}$/i.test(signature) ||
        typeof secretKey !== 'string' ||
        !secretKey
    ) {
        return false;
    }

    const expected = createHmac(
        'sha512',
        secretKey,
    ).update(rawBody).digest();

    return timingSafeEqual(
        expected,
        Buffer.from(signature, 'hex'),
    );
}

function verifyTimestamped({
    rawBody,
    header,
    secrets,
    now,
}) {
    if (
        typeof header !== 'string' ||
        header.length > MAX_HEADER_LENGTH ||
        !Array.isArray(secrets) ||
        secrets.length < 1 ||
        secrets.length > 2
    ) {
        return false;
    }

    let timestamp = null;
    const signatures = [];

    for (const part of header.split(',')) {
        const separator = part.indexOf('=');

        if (separator < 1) {
            continue;
        }

        const field = part.slice(
            0,
            separator,
        ).trim();

        const value = part.slice(
            separator + 1,
        ).trim();

        if (field === 't') {
            if (
                timestamp !== null ||
                !/^[1-9]\d{0,12}$/.test(value)
            ) {
                return false;
            }

            timestamp = Number(value);
        }

        if (field === 'v1') {
            const match =
                /^whk_[A-Za-z0-9_-]{1,128}:([a-f0-9]{128})$/
                    .exec(value);

            if (match) {
                signatures.push(
                    Buffer.from(match[1], 'hex'),
                );
            }

            if (signatures.length > MAX_SIGNATURES) {
                return false;
            }
        }
    }

    if (
        !Number.isSafeInteger(timestamp) ||
        !Number.isSafeInteger(now) ||
        Math.abs(now - timestamp) >
            TIMESTAMP_TOLERANCE_SECONDS ||
        signatures.length === 0
    ) {
        return false;
    }

    let matched = false;

    for (const secret of secrets) {
        if (
            typeof secret !== 'string' ||
            !secret.startsWith('whsec_') ||
            secret.length <= 6
        ) {
            return false;
        }

        const expected = createHmac(
            'sha512',
            secret,
        )
            .update(`${timestamp}.`)
            .update(rawBody)
            .digest();

        for (const signature of signatures) {
            if (
                timingSafeEqual(expected, signature)
            ) {
                matched = true;
            }
        }
    }

    return matched;
}

export function authenticatePaystackWebhook({
    rawBody,
    signature,
    secretKey,
    signingSecrets = [],
    now = Math.floor(Date.now() / 1000),
}) {
    if (!validBody(rawBody)) {
        return false;
    }

    // When a dedicated signing secret is configured,
    // legacy authentication must not become a downgrade.
    if (signingSecrets.length > 0) {
        return verifyTimestamped({
            rawBody,
            header: signature?.signingHeader,
            secrets: signingSecrets,
            now,
        });
    }

    // A new-format header without a configured secret
    // must fail closed rather than bypass verification.
    if (typeof signature !== 'string') {
        return false;
    }

    return verifyLegacy({
        rawBody,
        signature,
        secretKey,
    });
}