import {
    createCipheriv,
    createDecipheriv,
    createHash,
    createHmac,
    randomBytes,
    timingSafeEqual,
} from 'node:crypto';

const ENCRYPTION_ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;

function parseEncryptionKey(key) {
    if (
        typeof key !== 'string' ||
        !/^[a-fA-F0-9]{64}$/.test(key)
    ) {
        throw new TypeError(
            'Encryption key must contain 64 hexadecimal characters.',
        );
    }

    return Buffer.from(key, 'hex');
}

export function generateRandomHex(bytes = 32) {
    if (
        !Number.isSafeInteger(bytes) ||
        bytes < 1 ||
        bytes > 4096
    ) {
        throw new RangeError('Invalid random byte count.');
    }

    return randomBytes(bytes).toString('hex');
}

export function generateRandomBase64Url(bytes = 32) {
    if (
        !Number.isSafeInteger(bytes) ||
        bytes < 1 ||
        bytes > 4096
    ) {
        throw new RangeError('Invalid random byte count.');
    }

    return randomBytes(bytes).toString('base64url');
}

export function sha256(value) {
    return createHash('sha256')
        .update(value)
        .digest('hex');
}

export function hmacSha256(value, secret) {
    if (
        typeof secret !== 'string' ||
        secret.length === 0
    ) {
        throw new TypeError('A non-empty HMAC secret is required.');
    }

    return createHmac('sha256', secret)
        .update(value)
        .digest('hex');
}

export function constantTimeEqual(left, right) {
    if (
        typeof left !== 'string' ||
        typeof right !== 'string'
    ) {
        return false;
    }

    const first = createHash('sha256')
        .update(left)
        .digest();

    const second = createHash('sha256')
        .update(right)
        .digest();

    return timingSafeEqual(first, second);
}

export function encryptText(value, key, context = '') {
    if (typeof value !== 'string') {
        throw new TypeError('Encryption input must be a string.');
    }

    const iv = randomBytes(IV_BYTES);

    const cipher = createCipheriv(
        ENCRYPTION_ALGORITHM,
        parseEncryptionKey(key),
        iv,
        { authTagLength: AUTH_TAG_BYTES },
    );

    cipher.setAAD(Buffer.from(context, 'utf8'));

    const encrypted = Buffer.concat([
        cipher.update(value, 'utf8'),
        cipher.final(),
    ]);

    const tag = cipher.getAuthTag();

    return [
        'v1',
        iv.toString('base64url'),
        tag.toString('base64url'),
        encrypted.toString('base64url'),
    ].join('.');
}

export function decryptText(payload, key, context = '') {
    if (typeof payload !== 'string') {
        throw new TypeError('Invalid encrypted payload.');
    }

    const parts = payload.split('.');

    if (
        parts.length !== 4 ||
        parts[0] !== 'v1'
    ) {
        throw new Error('Unsupported encrypted payload.');
    }

    const [, ivValue, tagValue, encryptedValue] = parts;

    for (const value of [
        ivValue,
        tagValue,
        encryptedValue,
    ]) {
        if (!/^[A-Za-z0-9_-]*$/.test(value)) {
            throw new Error('Invalid encrypted payload encoding.');
        }
    }

    const iv = Buffer.from(ivValue, 'base64url');
    const tag = Buffer.from(tagValue, 'base64url');

    if (
        iv.length !== IV_BYTES ||
        tag.length !== AUTH_TAG_BYTES
    ) {
        throw new Error('Invalid encrypted payload metadata.');
    }

    const decipher = createDecipheriv(
        ENCRYPTION_ALGORITHM,
        parseEncryptionKey(key),
        iv,
        { authTagLength: AUTH_TAG_BYTES },
    );

    decipher.setAAD(Buffer.from(context, 'utf8'));
    decipher.setAuthTag(tag);

    return Buffer.concat([
        decipher.update(
            Buffer.from(encryptedValue, 'base64url'),
        ),
        decipher.final(),
    ]).toString('utf8');
}
