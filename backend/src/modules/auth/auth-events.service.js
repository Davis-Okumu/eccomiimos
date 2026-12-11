import {
    AUTH_EVENT_OPERATION,
    getAuthEventDefinition,
} from './auth-events.policy.js';

import {
    assertAuditContext,
} from '../audit/audit.context.js';

import {
    normalizeAuditActor,
    normalizeAuditRequestId,
    normalizeAuditIpAddress,
    assertAuditResourceType,
    normalizeAuditResourceId,
} from '../audit/audit.policy.js';

import {
    recordAuditEvent,
    recordTrustedAuditEvent,
} from '../audit/audit.service.js';

import {
    recordSecurityEvent,
    recordTrustedSecurityEvent,
} from '../audit/security-event.service.js';

/**
 * Shared authentication recording infrastructure.
 *
 * This module is an internal server-side service.
 *
 * It does not authenticate accounts, verify credentials,
 * authorize requests, issue sessions or decide whether
 * an authentication operation has succeeded.
 *
 * Authentication services remain responsible for
 * establishing the facts supplied to this module.
 */
export const AUTH_EVENT_RECORDING_POLICY = Object.freeze({
    supportsAdministrators: true,
    supportsClients: true,
    supportsAnonymousActors: true,
    supportsTrustedContext: true,
    supportsInternalLegacyIdentity: true,

    allowImplicitSystemIdentity: false,
    allowArbitraryMetadata: false,
    allowCallerDefinedReasonCodes: false,
    allowCallerDefinedEventTypes: false,
    allowCallerDefinedSeverity: false,

    preserveTransactionExecutor: true,
    requireExecutorForCombinedRecording: true,
    createIndependentTransactions: false,

    propagateRecordingFailures: true,
    retryAutomatically: false,

    requireCompletedAuthenticationForLogin: true,
    requireConfirmedEvidenceForMfaReplay: true,
});

const EVENT_INPUT_FIELDS = Object.freeze([
    'operation',
    'resourceType',
    'resourceId',
    'attemptCount',
    'affectedCount',
    'authenticationCompleted',
    'replayConfirmed',
]);

const LEGACY_IDENTITY_FIELDS = Object.freeze([
    'actorType',
    'actorId',
    'requestId',
    'ipAddress',
]);

/**
 * Read only explicitly permitted own data properties.
 *
 * Accessors, inherited properties and unexpected
 * fields are rejected rather than forwarded.
 */
function readRestrictedRecord(
    input,
    allowedFields,
    label,
) {
    if (
        input === null ||
        typeof input !== 'object' ||
        Array.isArray(input)
    ) {
        throw new TypeError(
            `Invalid ${label}.`,
        );
    }

    const prototype = Object.getPrototypeOf(input);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        throw new TypeError(
            `Invalid ${label} prototype.`,
        );
    }

    const result = Object.create(null);

    for (const key of Reflect.ownKeys(input)) {
        if (
            typeof key !== 'string' ||
            !allowedFields.includes(key)
        ) {
            throw new TypeError(
                `Unsupported ${label} field.`,
            );
        }

        const descriptor =
            Object.getOwnPropertyDescriptor(input, key);

        if (
            !descriptor ||
            !Object.hasOwn(descriptor, 'value')
        ) {
            throw new TypeError(
                `Invalid ${label} property.`,
            );
        }

        result[key] = descriptor.value;
    }

    return Object.freeze(result);
}

/**
 * Validate optional count metadata.
 */
function normalizeCount(value) {
    if (value === undefined) {
        return undefined;
    }

    if (
        !Number.isSafeInteger(value) ||
        value < 0
    ) {
        throw new TypeError(
            'Invalid authentication event count.',
        );
    }

    return value;
}

/**
 * Resource identifiers must be server-derived.
 *
 * Raw credentials, session tokens and verification
 * secrets must never be supplied as resource identities.
 */
function normalizeResourceId(value) {
    if (
        value === null ||
        value === undefined
    ) {
        return null;
    }

    if (typeof value === 'number') {
        if (
            !Number.isSafeInteger(value) ||
            value < 1
        ) {
            throw new TypeError(
                'Invalid authentication resource identity.',
            );
        }

        return normalizeAuditResourceId(
            String(value),
        );
    }

    if (typeof value === 'bigint') {
        if (value < 1n) {
            throw new TypeError(
                'Invalid authentication resource identity.',
            );
        }

        return normalizeAuditResourceId(
            String(value),
        );
    }

    return normalizeAuditResourceId(value);
}

/**
 * Construct metadata exclusively from the approved
 * policy reason code and validated numeric counts.
 */
function createMetadata(definition, input) {
    const metadata = {
        reasonCode: definition.reasonCode,
    };

    const attemptCount = normalizeCount(
        input.attemptCount,
    );

    const affectedCount = normalizeCount(
        input.affectedCount,
    );

    if (attemptCount !== undefined) {
        metadata.attemptCount = attemptCount;
    }

    if (affectedCount !== undefined) {
        metadata.affectedCount = affectedCount;
    }

    return Object.freeze(metadata);
}

/**
 * Validate caller-supplied operation evidence.
 *
 * These flags are internal assertions, not independent
 * authentication or MFA proof verification.
 */
function assertOperationEvidence(operation, input) {
    if (
        input.authenticationCompleted !== undefined &&
        typeof input.authenticationCompleted !== 'boolean'
    ) {
        throw new TypeError(
            'Invalid authentication completion evidence.',
        );
    }

    if (
        input.replayConfirmed !== undefined &&
        typeof input.replayConfirmed !== 'boolean'
    ) {
        throw new TypeError(
            'Invalid MFA replay evidence.',
        );
    }

    if (
        operation === AUTH_EVENT_OPERATION.LOGIN_COMPLETED &&
        input.authenticationCompleted !== true
    ) {
        throw new TypeError(
            'Completed authentication evidence is required.',
        );
    }

    if (
        operation === AUTH_EVENT_OPERATION.MFA_REPLAY &&
        input.replayConfirmed !== true
    ) {
        throw new TypeError(
            'Confirmed MFA replay evidence is required.',
        );
    }
}

/**
 * Prepare both recording payloads before performing
 * any persistence operation.
 */
function prepareRecording(input) {
    const safeInput = readRestrictedRecord(
        input,
        EVENT_INPUT_FIELDS,
        'authentication event input',
    );

    const operation = safeInput.operation;

    const definition = getAuthEventDefinition(
        operation,
    );

    assertOperationEvidence(
        operation,
        safeInput,
    );

    const metadata = createMetadata(
        definition,
        safeInput,
    );

    let auditPayload = null;
    let securityPayload = null;

    if (definition.recordAudit) {
        auditPayload = Object.freeze({
            action: definition.auditAction,

            resourceType: assertAuditResourceType(
                safeInput.resourceType,
            ),

            resourceId: normalizeResourceId(
                safeInput.resourceId,
            ),

            outcome: definition.auditOutcome,
            severity: definition.auditSeverity,

            metadata,
        });
    }
    else if (
        safeInput.resourceType !== undefined ||
        safeInput.resourceId !== undefined
    ) {
        throw new TypeError(
            'Audit resource fields are not supported for this event.',
        );
    }

    if (definition.recordSecurityEvent) {
        securityPayload = Object.freeze({
            eventType: definition.securityEventType,
            metadata,
        });
    }

    return Object.freeze({
        operation,
        auditPayload,
        securityPayload,
    });
}

/**
 * Validate an explicit internal legacy identity.
 *
 * Unlike the historical audit interface, this module
 * never converts a missing identity into a system actor.
 *
 * Anonymous authentication activity must be identified
 * explicitly.
 */
function normalizeLegacyIdentity(identity) {
    const safeIdentity = readRestrictedRecord(
        identity,
        LEGACY_IDENTITY_FIELDS,
        'authentication event identity',
    );

    const actorType = safeIdentity.actorType;
    const actorId = safeIdentity.actorId;

    if (
        !['admin', 'client', 'anonymous'].includes(actorType)
    ) {
        throw new TypeError(
            'Unsupported authentication event actor.',
        );
    }

    if (
        actorType === 'anonymous' &&
        actorId !== undefined &&
        actorId !== null
    ) {
        throw new TypeError(
            'Anonymous authentication actors cannot have an account identity.',
        );
    }

    const actor = normalizeAuditActor({
        actorType,

        administratorId: actorType === 'admin'
            ? actorId
            : null,

        clientId: actorType === 'client'
            ? actorId
            : null,
    });

    return Object.freeze({
        actor,

        requestId: normalizeAuditRequestId(
            safeIdentity.requestId,
        ),

        ipAddress: normalizeAuditIpAddress(
            safeIdentity.ipAddress,
        ),
    });
}

/**
 * Successful account operations require an identified
 * administrator or client.
 *
 * Anonymous actors remain valid for pre-authentication
 * security failures.
 */
function assertActorCompatibility(actor, recording) {
    if (
        !['admin', 'client', 'anonymous'].includes(
            actor.actorType,
        )
    ) {
        throw new TypeError(
            'Unsupported authentication recording actor.',
        );
    }

    if (
        recording.auditPayload !== null &&
        actor.actorType === 'anonymous' &&
        recording.operation !==
            AUTH_EVENT_OPERATION.PASSWORD_RESET_COMPLETED
    ) {
        throw new TypeError(
            'An identified account is required for this audit operation.',
        );
    }
}

/**
 * Combined recording requires a caller-owned executor.
 *
 * Executor presence alone cannot prove that a database
 * transaction is active. The caller must supply its
 * existing transaction connection.
 */
function assertExecutorCompatibility(
    recording,
    executor,
) {
    if (
        recording.operation ===
            AUTH_EVENT_OPERATION.PASSWORD_RESET_COMPLETED &&
        (
            executor === null ||
            executor === undefined
        )
    ) {
        throw new TypeError(
            'Password recovery audit requires a transaction executor.',
        );
    }

    if (
        recording.auditPayload !== null &&
        recording.securityPayload !== null &&
        (
            executor === null ||
            executor === undefined
        )
    ) {
        throw new TypeError(
            'Combined authentication recording requires a transaction executor.',
        );
    }
}

/**
 * Strict trusted-context recording interface.
 *
 * Actor identity and request correlation are taken
 * exclusively from the registered audit context.
 *
 * No legacy fallback is attempted if context validation
 * fails.
 */
export async function recordTrustedAuthEvent(
    context,
    input,
    executor,
) {
    const trusted = assertAuditContext(context);

    const recording = prepareRecording(input);

    assertActorCompatibility(
        trusted,
        recording,
    );

    assertExecutorCompatibility(
        recording,
        executor,
    );

    let audit = null;
    let security = null;

    if (recording.auditPayload !== null) {
        audit = await recordTrustedAuditEvent(
            trusted,
            recording.auditPayload,
            executor,
        );
    }

    if (recording.securityPayload !== null) {
        security = await recordTrustedSecurityEvent(
            trusted,
            recording.securityPayload,
            executor,
        );
    }

    return Object.freeze({
        operation: recording.operation,
        audit,
        security,
    });
}

/**
 * Explicit internal legacy recording interface.
 *
 * Intended for authentication services that have
 * established server-side account identity before
 * a trusted authenticated request context exists.
 *
 * Never pass request bodies or unverified identity
 * claims directly to this function.
 */
export async function recordAuthEvent(
    identity,
    input,
    executor,
) {
    const legacy = normalizeLegacyIdentity(
        identity,
    );

    const recording = prepareRecording(input);

    assertActorCompatibility(
        legacy.actor,
        recording,
    );

    assertExecutorCompatibility(
        recording,
        executor,
    );

    const actor = legacy.actor;

    let audit = null;
    let security = null;

    if (recording.auditPayload !== null) {
        audit = await recordAuditEvent({
            auth: {
                actorType: actor.actorType,

                actorId: actor.actorType === 'admin'
                    ? actor.administratorId
                    : actor.clientId,
            },

            requestId: legacy.requestId,
            ipAddress: legacy.ipAddress,

            action: recording.auditPayload.action,
            resourceType: recording.auditPayload.resourceType,
            resourceId: recording.auditPayload.resourceId,
            outcome: recording.auditPayload.outcome,
            severity: recording.auditPayload.severity,
            metadata: recording.auditPayload.metadata,
        }, executor);
    }

    if (recording.securityPayload !== null) {
        security = await recordSecurityEvent({
            administratorId: actor.administratorId,
            clientId: actor.clientId,

            requestId: legacy.requestId,
            ipAddress: legacy.ipAddress,

            eventType: recording.securityPayload.eventType,
            metadata: recording.securityPayload.metadata,
        }, executor);
    }

    return Object.freeze({
        operation: recording.operation,
        audit,
        security,
    });
}
