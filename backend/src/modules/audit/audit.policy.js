import { isIP } from 'node:net';

import {
    AUDIT_ACTION,
    AUDIT_ACTOR_TYPE,
    AUDIT_SEVERITY,
    AUDIT_OUTCOME,
} from '../../constants/audit.constants.js';

export const AUDIT_POLICY = Object.freeze({
    maximumResourceTypeLength: 100,
    maximumResourceIdLength: 100,
    maximumMetadataBytes: 8192,
    maximumSnapshotBytes: 16384,
    maximumMetadataFields: 40,
    maximumPageSize: 100,
    maximumStatisticsDays: 90,
    appendOnly: true,
    requireAuthenticatedManagement: true,
    allowRawRequestBodies: false,
    allowRawRequestHeaders: false,
    allowCredentials: false,
    allowSessionTokens: false,
    allowPaymentSecrets: false,
    allowArbitrarySnapshots: false,
    automaticDisposalEnabled: false,
});

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const RESOURCE_PATTERN =
    /^[a-z][a-z0-9_-]{0,99}$/;

const DATABASE_ID_PATTERN =
    /^[1-9][0-9]{0,19}$/;

const MAX_UNSIGNED_BIGINT =
    18446744073709551615n;

export function assertAuditDatabaseId(value) {
    if (
        typeof value !== 'string' &&
        typeof value !== 'number' &&
        typeof value !== 'bigint'
    ) {
        throw new TypeError('Invalid audit account identity.');
    }

    if (
        typeof value === 'number' &&
        !Number.isSafeInteger(value)
    ) {
        throw new TypeError('Unsafe audit account identity.');
    }

    const identity = String(value);

    if (
        !DATABASE_ID_PATTERN.test(identity) ||
        BigInt(identity) > MAX_UNSIGNED_BIGINT
    ) {
        throw new TypeError('Invalid audit account identity.');
    }

    return identity;
}

function assertEnum(value, catalogue, message) {
    if (!Object.values(catalogue).includes(value)) {
        throw new TypeError(message);
    }

    return value;
}

export function assertAuditAction(action) {
    return assertEnum(
        action,
        AUDIT_ACTION,
        'Invalid audit action.',
    );
}

export function assertAuditActorType(actorType) {
    return assertEnum(
        actorType,
        AUDIT_ACTOR_TYPE,
        'Invalid audit actor type.',
    );
}

export function assertAuditSeverity(severity) {
    return assertEnum(
        severity,
        AUDIT_SEVERITY,
        'Invalid audit severity.',
    );
}

export function assertAuditOutcome(outcome) {
    return assertEnum(
        outcome,
        AUDIT_OUTCOME,
        'Invalid audit outcome.',
    );
}

export function assertAuditResourceType(resourceType) {
    if (
        typeof resourceType !== 'string' ||
        !RESOURCE_PATTERN.test(resourceType)
    ) {
        throw new TypeError('Invalid audit resource type.');
    }

    return resourceType;
}

export function normalizeAuditResourceId(value) {
    if (value === null || value === undefined) {
        return null;
    }

    if (typeof value !== 'string') {
        throw new TypeError('Invalid audit resource identity.');
    }

    if (
        value.length > AUDIT_POLICY.maximumResourceIdLength ||
        !/^[A-Za-z0-9][A-Za-z0-9_.:-]*$/.test(value)
    ) {
        throw new TypeError('Invalid audit resource identity.');
    }

    return value;
}

export function normalizeAuditRequestId(value) {
    if (value === null || value === undefined) {
        return null;
    }

    if (
        typeof value !== 'string' ||
        !UUID_PATTERN.test(value)
    ) {
        throw new TypeError('Invalid audit request identity.');
    }

    return value.toLowerCase();
}

export function normalizeAuditIpAddress(value) {
    if (value === null || value === undefined) {
        return null;
    }

    if (
        typeof value !== 'string' ||
        isIP(value) === 0
    ) {
        throw new TypeError('Invalid audit IP address.');
    }

    return value;
}

export function normalizeAuditActor({
    actorType,
    administratorId = null,
    clientId = null,
}) {
    assertAuditActorType(actorType);

    if (actorType === 'admin') {
        if (clientId !== null) {
            throw new TypeError('Conflicting audit actor identity.');
        }

        return Object.freeze({
            actorType,
            administratorId: assertAuditDatabaseId(
                administratorId,
            ),
            clientId: null,
        });
    }

    if (actorType === 'client') {
        if (administratorId !== null) {
            throw new TypeError('Conflicting audit actor identity.');
        }

        return Object.freeze({
            actorType,
            administratorId: null,
            clientId: assertAuditDatabaseId(clientId),
        });
    }

    if (
        administratorId !== null ||
        clientId !== null
    ) {
        throw new TypeError('Unexpected audit account identity.');
    }

    return Object.freeze({
        actorType,
        administratorId: null,
        clientId: null,
    });
}
