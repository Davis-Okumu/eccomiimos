import {
    randomBytes,
    createCipheriv,
    createDecipheriv,
    createHash,
    hkdfSync,
} from 'node:crypto';

import {
    config,
} from '../config/env.js';

import {
    AuthenticationError,
    AuthorizationError,
    ValidationError,
    NotFoundError,
} from '../errors/index.js';

import {
    OUTBOX_ACTIVATION_POLICY,
} from './outbox.constants.js';

import {
    assertOutboxPublicId,
    assertOutboxStatus,
    assertOutboxEventType,
    assertOutboxAggregateType,
    assertOutboxAggregateId,
    normalizeOutboxDatabaseId,
    normalizeOutboxInspectionLimit,
} from './outbox.policy.js';

import {
    listOutboxInspectionRows,
    findOutboxInspectionRow,
    getOutboxInspectionStatistics,
} from './outbox.inspection.repository.js';

const CURSOR_VERSION = 'v1';
const CURSOR_TTL_MS = 15 * 60 * 1000;
const MAXIMUM_CURSOR_LENGTH = 2048;

/**
 * Deployment-stable, domain-separated cursor encryption.
 *
 * The application secret must be identical across instances
 * serving the same deployment. Secret rotation invalidates
 * existing cursors.
 */
function deriveCursorKey() {
    const secret = config.security.appSecret;

    if (
        typeof secret !== 'string' ||
        !/^[a-fA-F0-9]{128}$/.test(secret)
    ) {
        throw new Error(
            'Invalid outbox cursor key configuration.',
        );
    }

    return Buffer.from(
        hkdfSync(
            'sha256',
            Buffer.from(secret, 'hex'),
            Buffer.from('eccomiimos:outbox:cursor:salt:v1'),
            Buffer.from('eccomiimos:outbox:inspection:aes-256-gcm:v1'),
            32,
        ),
    );
}

const cursorKey = deriveCursorKey();

const FILTER_FIELDS = Object.freeze([
    'status',
    'eventType',
    'aggregateType',
    'aggregateId',
    'availableFrom',
    'availableUntil',
    'limit',
    'cursor',
]);

function requireInspectionAccess(auth) {
    if (!auth?.actorId) {
        throw new AuthenticationError();
    }

    if (
        auth.actorType !== 'admin' ||
        auth.mustChangePassword !== false ||
        (
            auth.mfaRequired === true &&
            auth.mfaVerified !== true
        ) ||
        !Array.isArray(auth.permissions) ||
        !auth.permissions.some(
            (permission) =>
                permission.resource === 'outbox' &&
                permission.action === 'read' &&
                permission.accessScope === 'all',
        )
    ) {
        throw new AuthorizationError();
    }

    return String(auth.actorId);
}

function normalizeDate(value) {
    if (
        typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
    ) {
        throw new TypeError(
            'Expected an ISO UTC timestamp.',
        );
    }

    const date = new Date(value);

    if (
        !Number.isFinite(date.getTime()) ||
        date.getUTCFullYear() < 1000 ||
        date.toISOString() !== value
    ) {
        throw new TypeError('Invalid UTC timestamp.');
    }

    return date;
}

function normalizeFilters(input = {}) {
    try {
        if (
            !input ||
            typeof input !== 'object' ||
            Array.isArray(input) ||
            (
                Object.getPrototypeOf(input) !==
                    Object.prototype &&
                Object.getPrototypeOf(input) !== null
            )
        ) {
            throw new TypeError();
        }

        for (const key of Reflect.ownKeys(input)) {
            const descriptor =
                Object.getOwnPropertyDescriptor(input, key);

            if (
                !FILTER_FIELDS.includes(key) ||
                !descriptor ||
                !Object.hasOwn(descriptor, 'value')
            ) {
                throw new TypeError();
            }
        }

        const filters = {};

        if (input.status !== undefined) {
            filters.status =
                assertOutboxStatus(input.status);
        }

        if (input.eventType !== undefined) {
            filters.eventType =
                assertOutboxEventType(input.eventType);
        }

        if (input.aggregateType !== undefined) {
            filters.aggregateType =
                assertOutboxAggregateType(
                    input.aggregateType,
                );
        }

        if (input.aggregateId !== undefined) {
            filters.aggregateId =
                assertOutboxAggregateId(
                    input.aggregateId,
                );
        }

        if (input.availableFrom !== undefined) {
            filters.availableFrom =
                normalizeDate(input.availableFrom);
        }

        if (input.availableUntil !== undefined) {
            filters.availableUntil =
                normalizeDate(input.availableUntil);
        }

        if (
            filters.availableFrom &&
            filters.availableUntil &&
            filters.availableFrom >=
                filters.availableUntil
        ) {
            throw new TypeError();
        }

        let limit = input.limit ?? 25;

        if (typeof limit === 'string') {
            if (!/^[1-9]\d{0,2}$/.test(limit)) {
                throw new TypeError();
            }

            limit = Number(limit);
        }

        filters.limit =
            normalizeOutboxInspectionLimit(limit);

        if (
            input.cursor !== undefined &&
            (
                typeof input.cursor !== 'string' ||
                input.cursor.length === 0 ||
                input.cursor.length >
                    MAXIMUM_CURSOR_LENGTH
            )
        ) {
            throw new TypeError();
        }

        return {
            filters: Object.freeze(filters),
            cursor: input.cursor,
        };
    } catch {
        throw new ValidationError(
            'Invalid outbox inspection filters.',
        );
    }
}

function createFilterFingerprint(filters) {
    return createHash('sha256')
        .update(JSON.stringify(filters))
        .digest('hex');
}

function createCursor({
    internalId,
    fingerprint,
    actorId,
}) {
    const iv = randomBytes(12);

    const cipher = createCipheriv(
        'aes-256-gcm',
        cursorKey,
        iv,
    );

    cipher.setAAD(
        Buffer.from('outbox-inspection:v1'),
    );

    const payload = JSON.stringify({
        internalId:
            normalizeOutboxDatabaseId(internalId),

        fingerprint,
        actorId,

        expiresAt: Date.now() + CURSOR_TTL_MS,
    });

    const ciphertext = Buffer.concat([
        cipher.update(payload, 'utf8'),
        cipher.final(),
    ]);

    return [
        CURSOR_VERSION,
        iv.toString('base64url'),
        cipher.getAuthTag().toString('base64url'),
        ciphertext.toString('base64url'),
    ].join('.');
}

function decodeCanonicalBase64Url(value) {
    if (
        typeof value !== 'string' ||
        !/^[A-Za-z0-9_-]+$/.test(value)
    ) {
        throw new TypeError('Invalid cursor encoding.');
    }

    const decoded = Buffer.from(value, 'base64url');

    if (
        decoded.length === 0 ||
        decoded.toString('base64url') !== value
    ) {
        throw new TypeError('Noncanonical cursor encoding.');
    }

    return decoded;
}

function decodeCursor(
    cursor,
    fingerprint,
    actorId,
) {
    try {
        const parts = cursor.split('.');

        if (
            parts.length !== 4 ||
            parts[0] !== CURSOR_VERSION
        ) {
            throw new Error();
        }

        const [, ivPart, tagPart, dataPart] = parts;

        for (const part of [
            ivPart,
            tagPart,
            dataPart,
        ]) {
            if (!/^[A-Za-z0-9_-]+$/.test(part)) {
                throw new Error();
            }
        }

        const iv = decodeCanonicalBase64Url(ivPart);
        const tag = decodeCanonicalBase64Url(tagPart);

        if (iv.length !== 12 || tag.length !== 16) {
            throw new Error();
        }

        const decipher = createDecipheriv(
            'aes-256-gcm',
            cursorKey,
            iv,
        );

        decipher.setAAD(
            Buffer.from('outbox-inspection:v1'),
        );

        decipher.setAuthTag(tag);

        const plaintext = Buffer.concat([
            decipher.update(
                decodeCanonicalBase64Url(dataPart),
            ),
            decipher.final(),
        ]).toString('utf8');

        const payload = JSON.parse(plaintext);

        if (
            payload.actorId !== actorId ||
            payload.fingerprint !== fingerprint ||
            !Number.isSafeInteger(payload.expiresAt) ||
            payload.expiresAt <= Date.now()
        ) {
            throw new Error();
        }

        return normalizeOutboxDatabaseId(
            payload.internalId,
        );
    } catch {
        throw new ValidationError(
            'Invalid or expired outbox cursor.',
        );
    }
}

function projectInspection(row) {
    return Object.freeze({
        publicId: row.publicId,
        eventType: row.eventType,
        aggregateType: row.aggregateType,
        aggregateId: row.aggregateId,
        status: row.status,
        attemptCount: row.attemptCount,
        availableAt: row.availableAt,
        leaseExpiresAt: row.leaseExpiresAt,
        processedAt: row.processedAt,
        failureCode: row.failureCode,
        metadataValid: row.metadataValid,
    });
}

export async function listAdministratorOutboxEvents({
    auth,
    query = {},
} = {}) {
    const actorId = requireInspectionAccess(auth);

    const {
        filters,
        cursor,
    } = normalizeFilters(query);

    const fingerprint =
        createFilterFingerprint(filters);

    const afterId = cursor
        ? decodeCursor(
            cursor,
            fingerprint,
            actorId,
        )
        : undefined;

    const result = await listOutboxInspectionRows({
        ...filters,
        afterId,
    });

    return Object.freeze({
        items: Object.freeze(
            result.items.map(projectInspection),
        ),

        pagination: Object.freeze({
            limit: filters.limit,
            hasMore: result.hasMore,

            nextCursor: result.nextInternalId
                ? createCursor({
                    internalId:
                        result.nextInternalId,
                    fingerprint,
                    actorId,
                })
                : null,
        }),
    });
}

export async function getAdministratorOutboxEvent({
    auth,
    publicId,
} = {}) {
    requireInspectionAccess(auth);

    let identifier;

    try {
        identifier = assertOutboxPublicId(publicId);
    } catch {
        throw new ValidationError(
            'Invalid outbox event identifier.',
        );
    }

    const event = await findOutboxInspectionRow(
        identifier,
    );

    if (!event) {
        throw new NotFoundError(
            'Outbox event not found.',
        );
    }

    return projectInspection(event);
}

export async function getAdministratorOutboxSummary({
    auth,
} = {}) {
    requireInspectionAccess(auth);

    return getOutboxInspectionStatistics({
        maxAttempts:
            config.outbox.execution.maxAttempts,
    });
}

export function getAdministratorOutboxCapabilities({
    auth,
} = {}) {
    requireInspectionAccess(auth);

    return Object.freeze({
        inspectionEnabled: true,

        publicationEnabled:
            config.outbox.publicationEnabled &&
            OUTBOX_ACTIVATION_POLICY.publicationReady,

        deliveryEnabled:
            config.outbox.execution.enabled &&
            OUTBOX_ACTIVATION_POLICY.deliveryReady,

        administrativeReplayEnabled: false,
        automaticDisposalEnabled: false,
        manualDeliveryEnabled: false,
        deletionEnabled: false,
        scheduledJobDeliveryEnabled: false,

        dedicatedWorker: true,
        deliveryGuarantee: 'at_least_once',

        maximumPageSize: 100,
        cursorLifetimeSeconds: CURSOR_TTL_MS / 1000,

        cursorScope: 'deployment_shared',
        payloadInspectionEnabled: false,
    });
}

export async function getAdministratorOutboxHealth({
    auth,
} = {}) {
    requireInspectionAccess(auth);

    const statistics =
        await getAdministratorOutboxSummary({
            auth,
        });

    const capabilities =
        getAdministratorOutboxCapabilities({
            auth,
        });

    const warnings = [];

    if (statistics.expiredLeases !== '0') {
        warnings.push('EXPIRED_LEASES');
    }

    if (statistics.malformedLeases !== '0') {
        warnings.push('MALFORMED_LEASES');
    }

    if (statistics.exhaustedPending !== '0') {
        warnings.push('EXHAUSTED_PENDING_EVENTS');
    }

    if (statistics.unknownStatus !== '0') {
        warnings.push('UNKNOWN_EVENT_STATUS');
    }

    if (statistics.failed !== '0') {
        warnings.push('FAILED_EVENTS_PRESENT');
    }

    if (
        !capabilities.deliveryEnabled &&
        statistics.readyPending !== '0'
    ) {
        warnings.push('DELIVERY_DISABLED_WITH_BACKLOG');
    }

    return Object.freeze({
        status: warnings.length
            ? 'attention_required'
            : capabilities.deliveryEnabled
                ? 'no_detected_anomalies'
                : 'disabled',

        observedAt: statistics.observedAt,

        warnings: Object.freeze(warnings),

        databaseInspectionAvailable: true,

        workerRuntimeVerified: false,

        publicationEnabled:
            capabilities.publicationEnabled,

        deliveryEnabled:
            capabilities.deliveryEnabled,

        statistics,
    });
}