import {
    insertAuditLog,
} from './audit.repository.js';

import {
    assertAuditContext,
} from './audit.context.js';

import {
    normalizeAuditActor,
    assertAuditAction,
    assertAuditResourceType,
    normalizeAuditResourceId,
    assertAuditOutcome,
    assertAuditSeverity,
    normalizeAuditRequestId,
    normalizeAuditIpAddress,
} from './audit.policy.js';

import {
    sanitizeAuditMetadata,
} from './audit.sanitizer.js';

/**
 * Shared append-only audit recording policy.
 *
 * Legacy recording remains available temporarily
 * for existing internal authentication and business
 * services while trusted contexts are introduced.
 */
export const AUDIT_RECORDING_POLICY = Object.freeze({
    appendOnly: true,

    supportsAdministrators: true,
    supportsCustomers: true,
    supportsAnonymousActors: true,
    supportsSystemActors: true,

    trustedContextRequiredForStrictRecording: true,

    legacyRecordingEnabled: true,
    legacyRecordingInternalOnly: true,

    preserveTransactionExecutor: true,
    requireSuccessfulInsertion: true,

    allowRawRequestBodies: false,
    allowRawRequestHeaders: false,
    allowCredentials: false,
    allowSessionTokens: false,
    allowArbitraryMetadata: false,

    snapshotPersistenceEnabled: false,
    automaticDisposalEnabled: false,
});

const EVENT_FIELDS = Object.freeze([
    'action',
    'resourceType',
    'resourceId',
    'outcome',
    'severity',
    'metadata',
]);

const LEGACY_FIELDS = Object.freeze([
    ...EVENT_FIELDS,
    'auth',
    'requestId',
    'ipAddress',
]);

/**
 * Accept plain internal records only.
 *
 * Accessor properties are rejected rather than
 * evaluated during audit event construction.
 */
function copyAllowedFields(input, allowedFields) {
    if (
        input === null ||
        typeof input !== 'object' ||
        Array.isArray(input)
    ) {
        throw new TypeError('Invalid audit event record.');
    }

    const prototype = Object.getPrototypeOf(input);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        throw new TypeError('Invalid audit event prototype.');
    }

    const result = Object.create(null);

    for (const key of Reflect.ownKeys(input)) {
        if (
            typeof key !== 'string' ||
            !allowedFields.includes(key)
        ) {
            throw new TypeError(
                'Unsupported audit event field.',
            );
        }

        const descriptor =
            Object.getOwnPropertyDescriptor(input, key);

        if (
            !descriptor ||
            !Object.hasOwn(descriptor, 'value')
        ) {
            throw new TypeError(
                'Audit event accessors are not permitted.',
            );
        }

        result[key] = descriptor.value;
    }

    return result;
}

function readOwnDataField(record, field) {
    const descriptor =
        Object.getOwnPropertyDescriptor(record, field);

    if (!descriptor) {
        return undefined;
    }

    if (!Object.hasOwn(descriptor, 'value')) {
        throw new TypeError(
            'Audit identity accessors are not permitted.',
        );
    }

    return descriptor.value;
}

/**
 * Existing authentication services sometimes provide
 * an account identity before a session has been issued.
 *
 * This compatibility boundary does not claim that
 * such identities are registered trusted contexts.
 *
 * Only internal server-side callers may use it.
 */
function normalizeLegacyActor(auth) {
    if (auth === null || auth === undefined) {
        return normalizeAuditActor({
            actorType: 'system',
        });
    }

    if (
        typeof auth !== 'object' ||
        Array.isArray(auth)
    ) {
        throw new TypeError('Invalid legacy audit identity.');
    }

    const actorType = readOwnDataField(
        auth,
        'actorType',
    );

    const actorId = readOwnDataField(
        auth,
        'actorId',
    );

    if (actorType === 'admin') {
        return normalizeAuditActor({
            actorType,
            administratorId: actorId,
            clientId: null,
        });
    }

    if (actorType === 'client') {
        return normalizeAuditActor({
            actorType,
            administratorId: null,
            clientId: actorId,
        });
    }

    if (
        actorType === 'system' ||
        actorType === 'anonymous'
    ) {
        if (
            actorId !== undefined &&
            actorId !== null
        ) {
            throw new TypeError(
                'Unexpected legacy audit account identity.',
            );
        }

        return normalizeAuditActor({
            actorType,
        });
    }

    throw new TypeError('Invalid legacy audit actor.');
}

function normalizeResourceIdentity(value) {
    if (value === null || value === undefined) {
        return null;
    }

    if (typeof value === 'number') {
        if (
            !Number.isSafeInteger(value) ||
            value < 1
        ) {
            throw new TypeError(
                'Invalid numeric audit resource identity.',
            );
        }

        return normalizeAuditResourceId(
            String(value),
        );
    }

    if (typeof value === 'bigint') {
        if (value < 1n) {
            throw new TypeError(
                'Invalid numeric audit resource identity.',
            );
        }

        return normalizeAuditResourceId(
            String(value),
        );
    }

    return normalizeAuditResourceId(value);
}

function normalizeEvent(input) {
    return Object.freeze({
        action: assertAuditAction(
            input.action,
        ),

        resourceType: assertAuditResourceType(
            input.resourceType,
        ),

        resourceId: normalizeResourceIdentity(
            input.resourceId,
        ),

        outcome: assertAuditOutcome(
            input.outcome === undefined
                ? 'success'
                : input.outcome,
        ),

        severity: assertAuditSeverity(
            input.severity === undefined
                ? 'info'
                : input.severity,
        ),

        metadata: sanitizeAuditMetadata(
            input.metadata === undefined
                ? {}
                : input.metadata,
        ),
    });
}

/**
 * Single shared persistence boundary.
 *
 * No new transaction is opened here. The supplied
 * executor is forwarded to the existing repository.
 *
 * A failed mandatory audit insertion is propagated
 * to the caller so that an enclosing transaction
 * can roll back.
 */
async function persistAuditEvent(
    actor,
    correlation,
    event,
    executor,
) {
    const result = await insertAuditLog({
        administratorId: actor.administratorId,
        clientId: actor.clientId,
        actorType: actor.actorType,

        action: event.action,
        resourceType: event.resourceType,
        resourceId: event.resourceId,

        outcome: event.outcome,
        severity: event.severity,

        requestId: correlation.requestId,
        ipAddress: correlation.ipAddress,

        metadata: event.metadata,
    }, executor);

    if (
        !result ||
        result.affectedRows !== 1
    ) {
        throw new Error(
            'Audit event insertion was not confirmed.',
        );
    }

    return result;
}

/**
 * Strict recording interface.
 *
 * Identity and request correlation are obtained
 * exclusively from a registered audit context.
 *
 * Event input cannot override the actor, IP address,
 * request identity or context source.
 */
export function recordTrustedAuditEvent(
    context,
    input,
    executor,
) {
    const trusted = assertAuditContext(context);

    const event = normalizeEvent(
        copyAllowedFields(input, EVENT_FIELDS),
    );

    const actor = normalizeAuditActor({
        actorType: trusted.actorType,
        administratorId: trusted.administratorId,
        clientId: trusted.clientId,
    });

    const correlation = Object.freeze({
        requestId: normalizeAuditRequestId(
            trusted.requestId,
        ),

        ipAddress: normalizeAuditIpAddress(
            trusted.ipAddress,
        ),
    });

    return persistAuditEvent(
        actor,
        correlation,
        event,
        executor,
    );
}

/**
 * Backward-compatible internal recording interface.
 *
 * Preserves the existing two-argument API:
 *
 *     recordAuditEvent(event, executor)
 *
 * All existing callers remain responsible for
 * supplying server-derived identity information.
 *
 * New request-facing integrations should use
 * recordTrustedAuditEvent instead.
 */
export function recordAuditEvent(input, executor) {
    const legacy = copyAllowedFields(
        input,
        LEGACY_FIELDS,
    );

    const actor = normalizeLegacyActor(
        legacy.auth,
    );

    const correlation = Object.freeze({
        requestId: normalizeAuditRequestId(
            legacy.requestId,
        ),

        ipAddress: normalizeAuditIpAddress(
            legacy.ipAddress,
        ),
    });

    const event = normalizeEvent(legacy);

    return persistAuditEvent(
        actor,
        correlation,
        event,
        executor,
    );
}
