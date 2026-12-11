import {
    sha256,
    generateRandomBase64Url,
} from './crypto.utils.js';

import {
    isPlainObject,
} from './object.utils.js';

export function generateIdempotencyKey() {
    return generateRandomBase64Url(24);
}

export function validateIdempotencyKey(value) {
    if (
        typeof value !== 'string' ||
        !/^[A-Za-z0-9._:-]{16,128}$/.test(value)
    ) {
        throw new TypeError('Invalid idempotency key.');
    }

    return value;
}

export function canonicalJson(value) {
    const active = new WeakSet();
    let visited = 0;

    function serialize(current, depth = 0) {
        visited += 1;

        if (depth > 50 || visited > 100000) {
            throw new RangeError('Fingerprint payload exceeds limits.');
        }

        if (
            current === null ||
            typeof current === 'string' ||
            typeof current === 'boolean'
        ) {
            return JSON.stringify(current);
        }

        if (typeof current === 'number') {
            if (!Number.isFinite(current)) {
                throw new TypeError('Non-finite JSON number.');
            }

            return JSON.stringify(current);
        }

        if (
            !Array.isArray(current) &&
            !isPlainObject(current)
        ) {
            throw new TypeError('Unsupported fingerprint value.');
        }

        if (active.has(current)) {
            throw new TypeError('Circular fingerprint payload.');
        }

        active.add(current);

        try {
            if (Array.isArray(current)) {
                const entries = [];

                for (let index = 0; index < current.length; index++) {
                    if (!Object.hasOwn(current, index)) {
                        throw new TypeError('Sparse arrays are unsupported.');
                    }

                    const descriptor =
                        Object.getOwnPropertyDescriptor(current, index);

                    if (!Object.hasOwn(descriptor, 'value')) {
                        throw new TypeError('Accessors are unsupported.');
                    }

                    entries.push(
                        serialize(descriptor.value, depth + 1),
                    );
                }

                return `[${entries.join(',')}]`;
            }

            const entries = Object.keys(current)
                .sort()
                .map((key) => {
                    const descriptor =
                        Object.getOwnPropertyDescriptor(current, key);

                    if (!Object.hasOwn(descriptor, 'value')) {
                        throw new TypeError('Accessors are unsupported.');
                    }

                    return (
                        JSON.stringify(key) +
                        ':' +
                        serialize(descriptor.value, depth + 1)
                    );
                });

            return `{${entries.join(',')}}`;
        } finally {
            active.delete(current);
        }
    }

    return serialize(value);
}

export function createRequestFingerprint({
    method,
    operation,
    actorId,
    payload,
}) {
    if (
        typeof method !== 'string' ||
        typeof operation !== 'string' ||
        operation.length === 0 ||
        typeof actorId !== 'string' ||
        actorId.length === 0
    ) {
        throw new TypeError('Fingerprint context is required.');
    }

    return sha256(
        canonicalJson({
            method: method.toUpperCase(),
            operation,
            actorId,
            payload,
        }),
    );
}
