import {
    BadRequestError,
} from '../../errors/validation.error.js';

import {
    NotFoundError,
} from '../../errors/not-found.error.js';

import {
    ConflictError,
} from '../../errors/conflict.error.js';

import {
    normalizePagination,
    createPaginatedResult,
} from '../../utils/pagination.utils.js';

import {
    PRIVACY_REQUEST_STATUS,
    assertPrivacyRequestType,
    assertPrivacyRequestStatus,
    canTransitionPrivacyRequest,
    normalizePrivacyRequestDescription,
} from './privacy-request.policy.js';

import {
    normalizeAuditRequestId,
} from './audit.policy.js';

import {
    PRIVACY_CUSTOMER_OPERATION,
    withPrivacyCustomerOperation,
    assertPrivacyCustomerContext,
    getPrivacyCustomerConnection,
    assertPrivacyCustomerRecord,
} from './privacy-authorization.service.js';

import {
    serializeCustomerPrivacyRequestDetail,
    serializeCustomerPrivacyRequests,
} from './privacy-serializer.js';

import {
    insertPrivacyRequest,
    listClientPrivacyRequests,
    countClientPrivacyRequests,
    findClientPrivacyRequestByPublicId,
    lockClientPrivacyRequestByPublicId,
    cancelClientPrivacyRequest,
} from './privacy-request.repository.js';

import {
    recordAuditEvent,
} from './audit.service.js';

export const CUSTOMER_PRIVACY_SERVICE_POLICY =
    Object.freeze({
        maximumPageSize: 100,
        maximumOffset: 1000000,
        allowCustomerDeadlineSelection: false,
        allowCustomerAssignment: false,
        allowCustomerStatusOverride: false,
        allowAutomaticErasure: false,
        requireTransactionalAudit: true,
        requireAuthenticatedOwnership: true,
    });

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SUBMISSION_FIELDS = Object.freeze([
    'requestType',
    'description',
]);

const QUERY_FIELDS = Object.freeze([
    'page',
    'limit',
    'requestType',
    'status',
    'from',
    'to',
]);

const FILTER_FIELDS = Object.freeze([
    'requestType',
    'status',
    'from',
    'to',
]);

function invalidInput() {
    return new BadRequestError(
        'Invalid privacy request input.',
    );
}

function normalizeInput(
    input,
    allowedFields,
) {
    if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input)
    ) {
        throw invalidInput();
    }

    const prototype =
        Object.getPrototypeOf(input);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        throw invalidInput();
    }

    const normalized = Object.create(null);

    for (const key of Reflect.ownKeys(input)) {
        if (
            typeof key !== 'string' ||
            !allowedFields.includes(key)
        ) {
            throw invalidInput();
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
            throw invalidInput();
        }

        normalized[key] = descriptor.value;
    }

    return normalized;
}

function normalizePublicId(publicId) {
    if (
        typeof publicId !== 'string' ||
        !UUID_PATTERN.test(publicId)
    ) {
        throw invalidInput();
    }

    return publicId.toLowerCase();
}

function normalizeRequestId(requestId) {
    try {
        return normalizeAuditRequestId(requestId);
    } catch {
        throw invalidInput();
    }
}

function normalizeSubmission(input) {
    const data = normalizeInput(
        input,
        SUBMISSION_FIELDS,
    );

    try {
        return Object.freeze({
            requestType:
                assertPrivacyRequestType(
                    data.requestType,
                ),

            description:
                normalizePrivacyRequestDescription(
                    data.description ?? null,
                ),
        });
    } catch {
        throw invalidInput();
    }
}

function normalizeFilterDate(value) {
    if (value === undefined) {
        return undefined;
    }

    if (
        typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/
            .test(value)
    ) {
        throw invalidInput();
    }

    const date = new Date(value);

    if (!Number.isFinite(date.getTime())) {
        throw invalidInput();
    }

    const expected = value.replace(
        /(?:\.(\d{1,3}))?Z$/,
        (_, fraction) =>
            `.${(fraction ?? '').padEnd(3, '0')}Z`,
    );

    if (
        date.toISOString() !== expected ||
        date.getUTCFullYear() < 1000 ||
        date.getUTCFullYear() > 9999
    ) {
        throw invalidInput();
    }

    return date.toISOString();
}

function normalizeListQuery(query) {
    const data = normalizeInput(
        query,
        QUERY_FIELDS,
    );

    let pagination;

    try {
        pagination = normalizePagination({
            page: data.page,
            limit: data.limit,
        });
    } catch {
        throw invalidInput();
    }

    if (
        !Number.isSafeInteger(pagination.limit) ||
        pagination.limit < 1 ||
        pagination.limit >
            CUSTOMER_PRIVACY_SERVICE_POLICY
                .maximumPageSize ||
        !Number.isSafeInteger(pagination.offset) ||
        pagination.offset < 0 ||
        pagination.offset >
            CUSTOMER_PRIVACY_SERVICE_POLICY
                .maximumOffset
    ) {
        throw invalidInput();
    }

    const filters = Object.create(null);

    for (const field of FILTER_FIELDS) {
        if (data[field] !== undefined) {
            filters[field] = data[field];
        }
    }

    try {
        if (filters.requestType !== undefined) {
            filters.requestType =
                assertPrivacyRequestType(
                    filters.requestType,
                );
        }

        if (filters.status !== undefined) {
            filters.status =
                assertPrivacyRequestStatus(
                    filters.status,
                );
        }
    } catch {
        throw invalidInput();
    }

    if (filters.from !== undefined) {
        filters.from = normalizeFilterDate(
            filters.from,
        );
    }

    if (filters.to !== undefined) {
        filters.to = normalizeFilterDate(
            filters.to,
        );
    }

    if (
        filters.from &&
        filters.to &&
        filters.from >= filters.to
    ) {
        throw invalidInput();
    }

    return {
        pagination,
        filters: Object.freeze(filters),
    };
}

function assertConfirmedMutation(result) {
    if (!result || result.affectedRows !== 1) {
        throw new Error(
            'Privacy request mutation was not confirmed.',
        );
    }

    return result;
}

/**
 * Customer lifecycle audit.
 *
 * The audit insert must succeed in the same
 * transaction as the privacy request mutation.
 */
async function recordCustomerPrivacyAudit(
    context,
    {
        action,
        publicId,
        requestId,
        reasonCode,
    },
) {
    assertPrivacyCustomerContext(context);

    const connection =
        getPrivacyCustomerConnection(context);

    const result = await recordAuditEvent(
        {
            auth: context.auth,
            action,
            resourceType: 'data_subject_requests',
            resourceId: publicId,
            outcome: 'success',
            severity: 'info',
            requestId,
            metadata: {
                affectedCount: 1,
                reasonCode,
            },
        },
        connection,
    );

    if (!result || result.affectedRows !== 1) {
        throw new Error(
            'Privacy lifecycle audit was not confirmed.',
        );
    }
}

/**
 * Read only through the authenticated customer scope.
 *
 * The repository intentionally excludes internal
 * customer identifiers from returned read records.
 */
async function requireCustomerDetail(
    context,
    publicId,
) {
    assertPrivacyCustomerContext(context);

    const record =
        await findClientPrivacyRequestByPublicId(
            context.clientId,
            publicId,
            getPrivacyCustomerConnection(context),
        );

    if (!record) {
        throw new NotFoundError();
    }

    return serializeCustomerPrivacyRequestDetail(
        record,
    );
}

/**
 * Submit a privacy request.
 *
 * Submitting an erasure request does not erase data.
 * Every submission enters the existing review workflow.
 */
export async function submitCustomerPrivacyRequest({
    auth,
    input,
    requestId = null,
} = {}) {
    const submission = normalizeSubmission(input);

    const normalizedRequestId =
        normalizeRequestId(requestId);

    return withPrivacyCustomerOperation(
        {
            auth,
            operation:
                PRIVACY_CUSTOMER_OPERATION.SUBMIT,
        },
        async (context) => {
            assertPrivacyCustomerContext(
                context,
                PRIVACY_CUSTOMER_OPERATION.SUBMIT,
            );

            const connection =
                getPrivacyCustomerConnection(context);

            const result = assertConfirmedMutation(
                await insertPrivacyRequest(
                    {
                        clientId: context.clientId,
                        requestType:
                            submission.requestType,
                        description:
                            submission.description,
                        dueAt: null,
                    },
                    connection,
                ),
            );

            const publicId = normalizePublicId(
                result.publicId,
            );

            const detail =
                await requireCustomerDetail(
                    context,
                    publicId,
                );

            if (
                detail.status !==
                PRIVACY_REQUEST_STATUS.PENDING
            ) {
                throw new Error(
                    'Unexpected initial privacy request status.',
                );
            }

            await recordCustomerPrivacyAudit(
                context,
                {
                    action: 'create',
                    publicId,
                    requestId: normalizedRequestId,
                    reasonCode:
                        'CUSTOMER_PRIVACY_REQUEST_SUBMITTED',
                },
            );

            return detail;
        },
    );
}

/**
 * List only requests belonging to the current customer.
 */
export async function getCustomerPrivacyRequests({
    auth,
    query = {},
} = {}) {
    const {
        pagination,
        filters,
    } = normalizeListQuery(query);

    return withPrivacyCustomerOperation(
        {
            auth,
            operation:
                PRIVACY_CUSTOMER_OPERATION.READ,
        },
        async (context) => {
            assertPrivacyCustomerContext(
                context,
                PRIVACY_CUSTOMER_OPERATION.READ,
            );

            const connection =
                getPrivacyCustomerConnection(context);

            const total =
                await countClientPrivacyRequests(
                    context.clientId,
                    filters,
                    connection,
                );

            const records =
                await listClientPrivacyRequests(
                    context.clientId,
                    {
                        filters,
                        limit: pagination.limit,
                        offset: pagination.offset,
                    },
                    connection,
                );

            return createPaginatedResult(
                serializeCustomerPrivacyRequests(
                    records,
                ),
                total,
                pagination,
            );
        },
    );
}

/**
 * Return a single customer-owned privacy request.
 *
 * Missing and foreign-owned requests produce the
 * same not-found response.
 */
export async function getCustomerPrivacyRequest({
    auth,
    publicId,
} = {}) {
    const normalizedPublicId =
        normalizePublicId(publicId);

    return withPrivacyCustomerOperation(
        {
            auth,
            operation:
                PRIVACY_CUSTOMER_OPERATION.READ,
        },
        async (context) => {
            assertPrivacyCustomerContext(
                context,
                PRIVACY_CUSTOMER_OPERATION.READ,
            );

            return requireCustomerDetail(
                context,
                normalizedPublicId,
            );
        },
    );
}

/**
 * Cancel a customer-owned privacy request.
 *
 * Only policy-approved cancellation transitions
 * are permitted. No request record is deleted.
 */
export async function cancelCustomerPrivacyRequest({
    auth,
    publicId,
    requestId = null,
} = {}) {
    const normalizedPublicId =
        normalizePublicId(publicId);

    const normalizedRequestId =
        normalizeRequestId(requestId);

    return withPrivacyCustomerOperation(
        {
            auth,
            operation:
                PRIVACY_CUSTOMER_OPERATION.CANCEL,
        },
        async (context) => {
            assertPrivacyCustomerContext(
                context,
                PRIVACY_CUSTOMER_OPERATION.CANCEL,
            );

            const connection =
                getPrivacyCustomerConnection(context);

            const record =
                await lockClientPrivacyRequestByPublicId(
                    context.clientId,
                    normalizedPublicId,
                    connection,
                );

            assertPrivacyCustomerRecord(
                context,
                record,
            );

            // Repeated cancellation is idempotent.
            if (
                record.status ===
                PRIVACY_REQUEST_STATUS.CANCELLED
            ) {
                return requireCustomerDetail(
                    context,
                    normalizedPublicId,
                );
            }

            if (
                !canTransitionPrivacyRequest(
                    record.status,
                    PRIVACY_REQUEST_STATUS.CANCELLED,
                )
            ) {
                throw new ConflictError(
                    'This privacy request cannot be cancelled.',
                );
            }

            assertConfirmedMutation(
                await cancelClientPrivacyRequest(
                    {
                        clientId: context.clientId,
                        publicId: normalizedPublicId,
                    },
                    connection,
                ),
            );

            const detail =
                await requireCustomerDetail(
                    context,
                    normalizedPublicId,
                );

            if (
                detail.status !==
                PRIVACY_REQUEST_STATUS.CANCELLED
            ) {
                throw new Error(
                    'Privacy cancellation was not confirmed.',
                );
            }

            await recordCustomerPrivacyAudit(
                context,
                {
                    action: 'status_changed',
                    publicId: normalizedPublicId,
                    requestId: normalizedRequestId,
                    reasonCode:
                        'CUSTOMER_PRIVACY_REQUEST_CANCELLED',
                },
            );

            return detail;
        },
    );
}
