import {
    assertAuditContext,
} from './audit.context.js';

import {
    normalizeAuditActor,
    normalizeAuditRequestId,
    normalizeAuditIpAddress,
} from './audit.policy.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    NotFoundError,
} from '../../errors/not-found.error.js';

import {
    ConflictError,
} from '../../errors/conflict.error.js';

import {
    normalizePagination,
    createPaginationMetadata,
} from '../../utils/pagination.utils.js';

import {
    assertAuditServiceActor,
    authorizeAuditAdministrator,
} from './audit-authorization.service.js';

import {
    assertSecurityEventType,
    getSecurityEventSeverity,
    assertSecurityEventResolvable,
} from './security-event.policy.js';

import {
    insertSecurityEvent,
    listSecurityEvents,
    countSecurityEvents,
    findSecurityEventByPublicId,
    lockSecurityEventByPublicId,
    resolveSecurityEvent,
    getSecurityEventStatistics,
} from './security-event.repository.js';

import {
    AUDIT_MANAGEMENT_OPERATION,
    withAuditManagementMutation,
    getAuditManagementConnection,
    recordAuditManagementMutation,
} from './audit-management.transaction.js';

/**
 * Security event application service.
 *
 * Administrative access is authorized independently
 * of HTTP middleware.
 *
 * Internal event recording is not an HTTP endpoint.
 * Event resolution is append-audited and transactional.
 */

export const SECURITY_EVENT_SERVICE_POLICY =
    Object.freeze({
        administratorReadPermission: 'read',
        administratorManagementPermission: 'manage',
        maximumPageSize: 100,
        maximumStatisticsDays: 90,
        allowCustomerAccess: false,
        allowEventDeletion: false,
        allowSeverityOverride: false,
        requireResolutionAudit: true,
    });

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FILTER_FIELDS = Object.freeze([
    'eventType',
    'severity',
    'administratorId',
    'clientId',
    'requestId',
    'resolved',
    'from',
    'to',
]);

const METADATA_FIELDS = Object.freeze([
    'reasonCode',
    'attemptCount',
    'affectedCount',
]);

function copyAllowedFields(
    input,
    allowedFields,
) {
    if (
        input === null ||
        typeof input !== 'object' ||
        Array.isArray(input)
    ) {
        throw new TypeError(
            'Expected a plain object.',
        );
    }

    const prototype =
        Object.getPrototypeOf(input);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        throw new TypeError(
            'Unsupported object prototype.',
        );
    }

    const output = {};

    for (const key of Reflect.ownKeys(input)) {
        if (
            typeof key !== 'string' ||
            !allowedFields.includes(key)
        ) {
            throw new TypeError(
                'Unsupported security event field.',
            );
        }

        const descriptor =
            Object.getOwnPropertyDescriptor(
                input,
                key,
            );

        if (
            !descriptor ||
            !Object.hasOwn(descriptor, 'value')
        ) {
            throw new TypeError(
                'Accessor properties are prohibited.',
            );
        }

        Object.defineProperty(output, key, {
            value: descriptor.value,
            enumerable: true,
            configurable: false,
            writable: false,
        });
    }

    return Object.freeze(output);
}

function normalizePublicId(publicId) {
    if (
        typeof publicId !== 'string' ||
        !UUID_PATTERN.test(publicId)
    ) {
        throw new TypeError(
            'Invalid security event identifier.',
        );
    }

    return publicId.toLowerCase();
}

function normalizeCount(value) {
    const count = Number(value);

    if (
        !Number.isSafeInteger(count) ||
        count < 0
    ) {
        throw new Error(
            'Invalid security event count.',
        );
    }

    return count;
}

function normalizeMetadata(metadata = {}) {
    const safe = copyAllowedFields(
        metadata,
        METADATA_FIELDS,
    );

    if (
        safe.reasonCode !== undefined &&
        (
            typeof safe.reasonCode !== 'string' ||
            !/^[A-Z][A-Z0-9_]{0,99}$/.test(
                safe.reasonCode,
            )
        )
    ) {
        throw new TypeError(
            'Invalid security event reason code.',
        );
    }

    for (const key of [
        'attemptCount',
        'affectedCount',
    ]) {
        if (
            safe[key] !== undefined &&
            (
                !Number.isSafeInteger(safe[key]) ||
                safe[key] < 0
            )
        ) {
            throw new TypeError(
                'Invalid security event metadata count.',
            );
        }
    }

    return safe;
}

function projectSecurityEvent(
    row,
    { detail = false } = {},
) {
    if (!row) {
        throw new NotFoundError(
            'Security event not found.',
        );
    }

    const event = {
        publicId: row.public_id,
        eventType: row.event_type,
        severity: row.severity,

        administratorPublicId:
            row.administrator_public_id ?? null,

        clientPublicId:
            row.client_public_id ?? null,

        requestId: row.request_id ?? null,
        resolved: row.resolved_at != null,
        resolvedAt: row.resolved_at ?? null,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    };

    if (detail) {
        event.ipAddress =
            row.ip_address ?? null;

        let metadata =
            row.metadata_json ?? {};

        if (typeof metadata === 'string') {
            metadata = JSON.parse(metadata);
        }

        // Legacy records may contain unsupported
        // metadata. Never expose arbitrary fields.
        const projectedMetadata = {};

        if (
            metadata &&
            typeof metadata === 'object' &&
            !Array.isArray(metadata)
        ) {
            for (const key of METADATA_FIELDS) {
                const descriptor =
                    Object.getOwnPropertyDescriptor(
                        metadata,
                        key,
                    );

                if (
                    descriptor &&
                    Object.hasOwn(descriptor, 'value')
                ) {
                    const value = descriptor.value;

                    if (
                        key === 'reasonCode' &&
                        typeof value === 'string' &&
                        /^[A-Z][A-Z0-9_]{0,99}$/.test(value)
                    ) {
                        projectedMetadata[key] = value;
                    }

                    if (
                        key !== 'reasonCode' &&
                        Number.isSafeInteger(value) &&
                        value >= 0
                    ) {
                        projectedMetadata[key] = value;
                    }
                }
            }
        }

        event.metadata =
            Object.freeze(projectedMetadata);
    }

    return Object.freeze(event);
}

async function authorizeRead(auth) {
    assertAuditServiceActor(auth, 'admin');

    await authorizeAuditAdministrator(
        auth,
        SECURITY_EVENT_SERVICE_POLICY
            .administratorReadPermission,
    );
}

/**
 * Shared security event recording policy.
 *
 * Recording is an internal application capability,
 * not a public or customer management endpoint.
 */
export const SECURITY_EVENT_RECORDING_POLICY =
    Object.freeze({
        supportsAdministrators: true,
        supportsCustomers: true,
        supportsAnonymousActors: true,
        supportsSystemActors: true,

        trustedContextRequiredForStrictRecording: true,

        legacyRecordingEnabled: true,
        legacyRecordingInternalOnly: true,

        preserveTransactionExecutor: true,
        requireSuccessfulInsertion: true,

        severityDerivedFromEventType: true,
        allowSeverityOverride: false,

        allowRawRequestBodies: false,
        allowRawRequestHeaders: false,
        allowCredentials: false,
        allowSessionTokens: false,
        allowArbitraryMetadata: false,

        persistActorType: false,
        allowCustomerManagement: false,
        allowPublicManagement: false,
        allowEventDeletion: false,
    });

const STRICT_SECURITY_EVENT_FIELDS = Object.freeze([
    'eventType',
    'metadata',
]);

const LEGACY_SECURITY_EVENT_FIELDS = Object.freeze([
    'eventType',
    'administratorId',
    'clientId',
    'ipAddress',
    'requestId',
    'metadata',
]);

/**
 * Normalize legacy account identifiers.
 *
 * The legacy interface remains temporarily
 * available to internal server-side callers.
 *
 * Legacy account identifiers do not establish
 * a registered trusted request context.
 */
function normalizeLegacySecurityActor(input) {
    const administratorId =
        input.administratorId === undefined
            ? null
            : input.administratorId;

    const clientId =
        input.clientId === undefined
            ? null
            : input.clientId;

    if (
        administratorId !== null &&
        clientId !== null
    ) {
        throw new TypeError(
            'Security event identities are mutually exclusive.',
        );
    }

    if (administratorId !== null) {
        return normalizeAuditActor({
            actorType: 'admin',
            administratorId,
            clientId: null,
        });
    }

    if (clientId !== null) {
        return normalizeAuditActor({
            actorType: 'client',
            administratorId: null,
            clientId,
        });
    }

    return normalizeAuditActor({
        actorType: 'anonymous',
    });
}

/**
 * Construct a restricted event payload.
 *
 * Security events deliberately use a narrower
 * metadata allowlist than general audit logs.
 *
 * Only reasonCode, attemptCount and affectedCount
 * are permitted by normalizeMetadata.
 */
function normalizeSecurityRecordingEvent(input) {
    const eventType = assertSecurityEventType(
        input.eventType,
    );

    const metadata = normalizeMetadata(
        input.metadata === undefined
            ? {}
            : input.metadata,
    );

    return Object.freeze({
        eventType,
        metadata,
    });
}

/**
 * Shared security event persistence boundary.
 *
 * Severity is controlled by the event catalogue
 * and independently derived by the repository.
 *
 * No independent transaction is opened here.
 * The supplied executor is forwarded unchanged.
 */
async function persistSecurityRecording(
    actor,
    correlation,
    event,
    executor,
) {
    const result = await insertSecurityEvent({
        eventType: event.eventType,

        administratorId: actor.administratorId,
        clientId: actor.clientId,

        ipAddress: correlation.ipAddress,
        requestId: correlation.requestId,

        metadata: event.metadata,
    }, executor);

    if (
        !result ||
        result.affectedRows !== 1 ||
        typeof result.publicId !== 'string'
    ) {
        throw new Error(
            'Security event insertion failed.',
        );
    }

    return Object.freeze({
        publicId: normalizePublicId(
            result.publicId,
        ),

        eventType: event.eventType,

        severity: getSecurityEventSeverity(
            event.eventType,
        ),
    });
}

/**
 * Strict internal security event recording.
 *
 * Actor identity, request ID and IP address are
 * obtained exclusively from a registered context.
 *
 * Callers cannot override identity, severity,
 * request correlation or context provenance.
 */
export async function recordTrustedSecurityEvent(
    context,
    input,
    executor,
) {
    const trusted = assertAuditContext(context);

    const safeInput = copyAllowedFields(
        input,
        STRICT_SECURITY_EVENT_FIELDS,
    );

    const actor = normalizeAuditActor({
        actorType: trusted.actorType,

        administratorId:
            trusted.administratorId,

        clientId:
            trusted.clientId,
    });

    const correlation = Object.freeze({
        requestId: normalizeAuditRequestId(
            trusted.requestId,
        ),

        ipAddress: normalizeAuditIpAddress(
            trusted.ipAddress,
        ),
    });

    const event =
        normalizeSecurityRecordingEvent(
            safeInput,
        );

    return persistSecurityRecording(
        actor,
        correlation,
        event,
        executor,
    );
}

/**
 * Backward-compatible internal recording.
 *
 * Preserves the existing recordSecurityEvent
 * input object and optional executor.
 *
 * New HTTP integrations must use the strict
 * registered-context recording interface.
 */
export async function recordSecurityEvent(
    input = {},
    executor,
) {
    const safeInput = copyAllowedFields(
        input,
        LEGACY_SECURITY_EVENT_FIELDS,
    );

    const actor =
        normalizeLegacySecurityActor(
            safeInput,
        );

    const correlation = Object.freeze({
        requestId: normalizeAuditRequestId(
            safeInput.requestId ?? null,
        ),

        ipAddress: normalizeAuditIpAddress(
            safeInput.ipAddress ?? null,
        ),
    });

    const event =
        normalizeSecurityRecordingEvent(
            safeInput,
        );

    return persistSecurityRecording(
        actor,
        correlation,
        event,
        executor,
    );
}

/**
 * Administrator security event listing.
 */

export async function getManagedSecurityEvents({
    auth,
    filters = {},
    page = 1,
    limit = 25,
} = {}) {
    await authorizeRead(auth);

    const safeFilters = copyAllowedFields(
        filters,
        FILTER_FIELDS,
    );

    const pagination = normalizePagination({
        page,
        limit,
    });

    if (
        pagination.limit >
        SECURITY_EVENT_SERVICE_POLICY.maximumPageSize
    ) {
        throw new TypeError(
            'Security event page size exceeds policy.',
        );
    }

    const rows = await listSecurityEvents({
        filters: safeFilters,
        limit: pagination.limit,
        offset: pagination.offset,
    });

    const total = normalizeCount(
        await countSecurityEvents(safeFilters),
    );

    return {
        items: rows.map((row) =>
            projectSecurityEvent(row),
        ),

        pagination: createPaginationMetadata(
            total,
            pagination,
        ),
    };
}

/**
 * Administrator security event detail.
 */

export async function getManagedSecurityEvent({
    auth,
    publicId,
} = {}) {
    await authorizeRead(auth);

    const normalizedId =
        normalizePublicId(publicId);

    const row =
        await findSecurityEventByPublicId(
            normalizedId,
        );

    return projectSecurityEvent(row, {
        detail: true,
    });
}

/**
 * Administrator security statistics.
 *
 * Date validation and the maximum reporting interval
 * are enforced by the repository.
 */

export async function getManagedSecurityStatistics({
    auth,
    from,
    to,
} = {}) {
    await authorizeRead(auth);

    return getSecurityEventStatistics({
        from,
        to,
    });
}

/**
 * Resolve one existing security event.
 *
 * Password verification, fresh TOTP, current
 * permissions and transaction lifecycle are enforced
 * by the management coordinator.
 */

export async function resolveManagedSecurityEvent({
    auth,
    publicId,
    reasonCode,
    currentPassword,
    code,
    requestId = null,
    ipAddress = null,
} = {}) {
    assertAuditServiceActor(auth, 'admin');

    if (auth.actorType !== 'admin') {
        throw new AuthorizationError();
    }

    const normalizedId =
        normalizePublicId(publicId);

    return withAuditManagementMutation(
        {
            auth,

            operation:
                AUDIT_MANAGEMENT_OPERATION
                    .RESOLVE_SECURITY_EVENT,

            reasonCode,
            currentPassword,
            code,
            requestId,
            ipAddress,
        },
        async (context) => {
            const connection =
                getAuditManagementConnection(
                    context,
                );

            const existing =
                await lockSecurityEventByPublicId(
                    normalizedId,
                    connection,
                );

            if (!existing) {
                throw new NotFoundError(
                    'Security event not found.',
                );
            }

            assertSecurityEventResolvable(
                existing,
            );

            const result =
                await resolveSecurityEvent(
                    normalizedId,
                    connection,
                );

            if (result.affectedRows !== 1) {
                throw new ConflictError(
                    'Security event resolution failed.',
                );
            }

            const updated =
                await findSecurityEventByPublicId(
                    normalizedId,
                    connection,
                );

            if (
                !updated ||
                updated.public_id !== normalizedId ||
                updated.resolved_at == null
            ) {
                throw new Error(
                    'Security event resolution verification failed.',
                );
            }

            await recordAuditManagementMutation(
                context,
                {
                    resourceId: normalizedId,
                    affectedCount: 1,
                    changedFieldCount: 1,
                },
            );

            return projectSecurityEvent(
                updated,
                { detail: true },
            );
        },
    );
}