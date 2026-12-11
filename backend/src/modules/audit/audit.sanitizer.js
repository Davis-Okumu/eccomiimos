import {
    AUDIT_POLICY,
} from './audit.policy.js';

const METADATA_COUNT_FIELDS = Object.freeze([
    'affectedCount',
    'changedFieldCount',
    'attemptCount',
    'durationMs',
    'recordCount',
    'fileCount',
]);

const METADATA_CODE_FIELDS = Object.freeze([
    'reasonCode',
    'operationCode',
    'providerCode',
    'failureCode',
]);

const METADATA_BOOLEAN_FIELDS = Object.freeze([
    'mfaVerified',
    'emailVerified',
    'sessionRevoked',
    'automatic',
    'retryable',
]);

const CODE_PATTERN =
    /^[A-Z][A-Z0-9_]{0,99}$/;

const SNAPSHOT_STATUS_PATTERN =
    /^[a-z][a-z0-9_-]{0,49}$/;

const SNAPSHOT_FIELDS = Object.freeze([
    'status',
    'isActive',
    'isPublished',
    'isArchived',
    'rowVersion',
]);

function assertPlainRecord(value) {
    if (
        value === null ||
        typeof value !== 'object' ||
        Array.isArray(value)
    ) {
        throw new TypeError('Invalid audit record.');
    }

    const prototype = Object.getPrototypeOf(value);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        throw new TypeError('Invalid audit record prototype.');
    }
}

function readOwnValue(record, field) {
    const descriptor =
        Object.getOwnPropertyDescriptor(record, field);

    if (!descriptor || !('value' in descriptor)) {
        return undefined;
    }

    return descriptor.value;
}

function assertSize(value, maximumBytes) {
    const serialized = JSON.stringify(value);

    if (
        Buffer.byteLength(serialized, 'utf8') >
        maximumBytes
    ) {
        throw new RangeError('Audit payload exceeds size limit.');
    }
}

export function sanitizeAuditMetadata(metadata = {}) {
    assertPlainRecord(metadata);

    const result = {};

    for (const field of METADATA_COUNT_FIELDS) {
        const value = readOwnValue(metadata, field);

        if (
            Number.isSafeInteger(value) &&
            value >= 0
        ) {
            result[field] = value;
        }
    }

    for (const field of METADATA_CODE_FIELDS) {
        const value = readOwnValue(metadata, field);

        if (
            typeof value === 'string' &&
            CODE_PATTERN.test(value)
        ) {
            result[field] = value;
        }
    }

    for (const field of METADATA_BOOLEAN_FIELDS) {
        const value = readOwnValue(metadata, field);

        if (typeof value === 'boolean') {
            result[field] = value;
        }
    }

    if (
        Object.keys(result).length >
        AUDIT_POLICY.maximumMetadataFields
    ) {
        throw new RangeError('Too many audit metadata fields.');
    }

    assertSize(
        result,
        AUDIT_POLICY.maximumMetadataBytes,
    );

    return Object.freeze(result);
}

export function sanitizeAuditSnapshot(snapshot) {
    if (snapshot === null || snapshot === undefined) {
        return null;
    }

    assertPlainRecord(snapshot);

    const result = {};

    for (const field of SNAPSHOT_FIELDS) {
        const value = readOwnValue(snapshot, field);

        if (field === 'status') {
            if (
                typeof value === 'string' &&
                SNAPSHOT_STATUS_PATTERN.test(value)
            ) {
                result[field] = value;
            }

            continue;
        }

        if (field === 'rowVersion') {
            if (
                Number.isSafeInteger(value) &&
                value > 0
            ) {
                result[field] = value;
            }

            continue;
        }

        if (typeof value === 'boolean') {
            result[field] = value;
        }
    }

    assertSize(
        result,
        AUDIT_POLICY.maximumSnapshotBytes,
    );

    return Object.freeze(result);
}

export function createSanitizedAuditPayload({
    metadata = {},
    before = null,
    after = null,
} = {}) {
    return Object.freeze({
        metadata: sanitizeAuditMetadata(metadata),
        before: sanitizeAuditSnapshot(before),
        after: sanitizeAuditSnapshot(after),
    });
}
