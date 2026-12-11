import argon2 from 'argon2';

export const DEFAULT_PASSWORD_HASH_OPTIONS = Object.freeze({
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
    hashLength: 32,
});

export function validatePasswordInput(password) {
    if (typeof password !== 'string') {
        throw new TypeError('Password must be a string.');
    }

    if (
        password.length === 0 ||
        Buffer.byteLength(password, 'utf8') > 1024
    ) {
        throw new RangeError('Invalid password length.');
    }

    return password;
}

export async function hashPassword(password) {
    validatePasswordInput(password);

    return argon2.hash(password, {
        ...DEFAULT_PASSWORD_HASH_OPTIONS,
        type: argon2.argon2id,
    });
}

export async function verifyPassword(hash, password) {
    if (
        typeof hash !== 'string' ||
        !hash.startsWith('$argon2id$')
    ) {
        return false;
    }

    try {
        validatePasswordInput(password);

        return await argon2.verify(hash, password);
    } catch {
        return false;
    }
}

export function passwordNeedsRehash(hash) {
    if (
        typeof hash !== 'string' ||
        !hash.startsWith('$argon2id$')
    ) {
        return true;
    }

    try {
        return argon2.needsRehash(
            hash,
            DEFAULT_PASSWORD_HASH_OPTIONS,
        );
    } catch {
        return true;
    }
}
