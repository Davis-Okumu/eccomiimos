import {
    createHash,
    randomBytes,
    randomUUID,
    timingSafeEqual,
} from 'node:crypto';

import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
} from './commercial.policy.js';

import {
    isHighRiskCommercialOperation,
} from './commercial.permissions.js';

export const COMMERCIAL_PROOF_POLICY = Object.freeze({
    lifetimeSeconds: 300,
    tokenBytes: 32,
    maximumIntentBytes: 16384,
    maximumIntentDepth: 8,
    maximumIntentFields: 100,
    requireCurrentPassword: true,
    requireFreshMfa: true,
    allowRecoveryCode: false,
    allowTokenReuse: false,
    requireSessionBinding: true,
    requireResourceVersion: true,
    requireMutationIntent: true,
    allowNestedTransaction: false,
});

const HASH_PATTERN = /^[a-f0-9]{64}$/;

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function digest(value) {
    return createHash('sha256')
        .update(value, 'utf8')
        .digest('hex');
}

export function assertProofHash(value) {
    if (
        typeof value !== 'string' ||
        !HASH_PATTERN.test(value)
    ) {
        throw new AuthorizationError();
    }

    return value;
}

export function equalProofHashes(left, right) {
    return timingSafeEqual(
        Buffer.from(assertProofHash(left), 'hex'),
        Buffer.from(assertProofHash(right), 'hex'),
    );
}

export function createCommercialProofToken() {
    return Object.freeze({
        publicId: randomUUID(),

        token: randomBytes(
            COMMERCIAL_PROOF_POLICY.tokenBytes,
        ).toString('base64url'),
    });
}

export function hashCommercialProofToken(token) {
    if (
        typeof token !== 'string' ||
        !TOKEN_PATTERN.test(token)
    ) {
        throw new AuthorizationError();
    }

    const decoded = Buffer.from(token, 'base64url');

    if (
        decoded.length !==
            COMMERCIAL_PROOF_POLICY.tokenBytes ||
        decoded.toString('base64url') !== token
    ) {
        throw new AuthorizationError();
    }

    return digest(
        `eccomiimos:commercial-proof:v1:${token}`,
    );
}

export function normalizeProofRequestId(value) {
    if (value === null || value === undefined) {
        return null;
    }

    return normalizePublicId(value);
}

export function normalizeProofIdentity(identity) {
    if (
        !identity ||
        identity.actorType !== 'admin' ||
        identity.mfaVerified !== true ||
        identity.mustChangePassword !== false ||
        typeof identity.csrfTokenHash !== 'string' ||
        !HASH_PATTERN.test(identity.csrfTokenHash)
    ) {
        throw new AuthorizationError();
    }

    return Object.freeze({
        administratorId: normalizeDatabaseId(
            identity.actorId,
        ),

        sessionId: normalizeDatabaseId(
            identity.sessionId,
        ),

        sessionBindingHash: digest(
            JSON.stringify([
                'commercial-session-v1',
                normalizeDatabaseId(identity.actorId),
                normalizeDatabaseId(identity.sessionId),
                identity.csrfTokenHash,
            ]),
        ),
    });
}

function normalizeIntentValue(
    value,
    depth,
    state,
) {
    if (
        depth >
        COMMERCIAL_PROOF_POLICY.maximumIntentDepth
    ) {
        throw new TypeError(
            'Commercial intent exceeds depth limit.',
        );
    }

    if (
        value === null ||
        typeof value === 'boolean' ||
        typeof value === 'string'
    ) {
        return value;
    }

    if (typeof value === 'number') {
        if (!Number.isSafeInteger(value)) {
            throw new TypeError(
                'Use normalized decimal strings for monetary intent.',
            );
        }

        return value;
    }

    if (Array.isArray(value)) {
        state.fields += value.length;

        if (
            state.fields >
            COMMERCIAL_PROOF_POLICY.maximumIntentFields
        ) {
            throw new TypeError(
                'Commercial intent exceeds field limit.',
            );
        }

        return value.map(item =>
            normalizeIntentValue(
                item,
                depth + 1,
                state,
            ),
        );
    }

    if (
        !value ||
        typeof value !== 'object'
    ) {
        throw new TypeError(
            'Unsupported commercial intent value.',
        );
    }

    const prototype = Object.getPrototypeOf(value);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        throw new TypeError(
            'Invalid commercial intent object.',
        );
    }

    const result = Object.create(null);
    const keys = Object.keys(value).sort();

    state.fields += keys.length;

    if (
        state.fields >
        COMMERCIAL_PROOF_POLICY.maximumIntentFields
    ) {
        throw new TypeError(
            'Commercial intent exceeds field limit.',
        );
    }

    for (const key of keys) {
        if (
            !/^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(key) ||
            [
                '__proto__',
                'constructor',
                'prototype',
            ].includes(key) ||
            /password|secret|token|credential|totp|csrf|recoverycode/i
                .test(key)
        ) {
            throw new TypeError(
                'Invalid commercial intent field.',
            );
        }

        const descriptor =
            Object.getOwnPropertyDescriptor(
                value,
                key,
            );

        if (
            !descriptor ||
            !Object.hasOwn(descriptor, 'value')
        ) {
            throw new TypeError(
                'Invalid commercial intent descriptor.',
            );
        }

        result[key] = normalizeIntentValue(
            descriptor.value,
            depth + 1,
            state,
        );
    }

    return result;
}

export function hashCommercialMutationIntent(intent) {
    if (
        !intent ||
        typeof intent !== 'object' ||
        Array.isArray(intent) ||
        Object.keys(intent).length === 0
    ) {
        throw new TypeError(
            'Explicit commercial mutation intent required.',
        );
    }

    const canonical = JSON.stringify(
        normalizeIntentValue(
            intent,
            0,
            { fields: 0 },
        ),
    );

    if (
        Buffer.byteLength(canonical, 'utf8') >
        COMMERCIAL_PROOF_POLICY.maximumIntentBytes
    ) {
        throw new TypeError(
            'Commercial mutation intent exceeds size limit.',
        );
    }

    return digest(
        `eccomiimos:commercial-intent:v1:${canonical}`,
    );
}

export function normalizeCommercialProofTarget({
    operation,
    resourceId,
    resourceVersion,
    intent,
}) {
    if (
        !isHighRiskCommercialOperation(operation)
    ) {
        throw new AuthorizationError();
    }

    return Object.freeze({
        operation,

        resourceId: normalizePublicId(
            resourceId,
        ),

        resourceVersion: normalizeDatabaseId(
            resourceVersion,
        ),

        intentHash: hashCommercialMutationIntent(
            intent,
        ),
    });
}

export function assertCommercialProofBinding(
    proof,
    identity,
    target,
) {
    if (
        !proof ||
        proof.consumed_at != null ||
        proof.revoked_at != null ||
        Number(proof.is_expired) !== 0 ||
        normalizeDatabaseId(
            proof.administrator_id,
        ) !== identity.administratorId ||
        normalizeDatabaseId(
            proof.session_id,
        ) !== identity.sessionId ||
        proof.operation !== target.operation ||
        normalizePublicId(
            proof.resource_public_id,
        ) !== target.resourceId ||
        normalizeDatabaseId(
            proof.resource_version,
        ) !== target.resourceVersion ||
        !equalProofHashes(
            proof.session_binding_hash,
            identity.sessionBindingHash,
        ) ||
        !equalProofHashes(
            proof.intent_hash,
            target.intentHash,
        )
    ) {
        throw new AuthorizationError();
    }

    return true;
}
