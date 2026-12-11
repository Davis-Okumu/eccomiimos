import {
    BadRequestError,
} from '../../errors/validation.error.js';

import {
    ConflictError,
} from '../../errors/conflict.error.js';

import {
    NotFoundError,
} from '../../errors/not-found.error.js';

import {
    normalizePagination,
    createPaginatedResult,
} from '../../utils/pagination.utils.js';

import {
    lockAccount,
} from '../auth/auth.repository.js';

import {
    listEffectivePermissions,
} from '../permissions/permissions.repository.js';

import {
    assertAuditDatabaseId,
} from './audit.policy.js';

import {
    withPrivacyAdministratorRead,
} from './privacy-authorization.service.js';

import {
    AUDIT_MANAGEMENT_OPERATION,
    withAuditManagementMutation,
    getAuditManagementConnection,
    recordAuditManagementMutation,
} from './audit-management.transaction.js';

import {
    PRIVACY_REQUEST_STATUS,
    assertPrivacyRequestType,
    assertPrivacyRequestStatus,
    canTransitionPrivacyRequest,
    isTerminalPrivacyRequest,
} from './privacy-request.policy.js';

import {
    listPrivacyRequests,
    countPrivacyRequests,
    findPrivacyRequestByPublicId,
    lockPrivacyRequestByPublicId,
    assignPrivacyRequest,
    updatePrivacyRequestDeadline,
    transitionPrivacyRequest,
    getPrivacyRequestStatistics,
} from './privacy-request.repository.js';

import {
    serializeAdministratorPrivacyRequestDetail,
    serializeAdministratorPrivacyRequests,
} from './privacy-serializer.js';

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LIST_FIELDS = Object.freeze([
    'page',
    'limit',
    'requestType',
    'status',
    'clientId',
    'assignedAdminId',
    'unassigned',
    'overdue',
    'from',
    'to',
]);

const FILTER_FIELDS = Object.freeze([
    'requestType',
    'status',
    'clientId',
    'assignedAdminId',
    'unassigned',
    'overdue',
    'from',
    'to',
]);

const MAXIMUM_OFFSET = 1000000;
const MAXIMUM_STATISTICS_DAYS = 366;

function validateInput(operation) {
    try {
        return operation();
    } catch (error) {
        if (
            error instanceof TypeError ||
            error instanceof RangeError
        ) {
            throw new BadRequestError({
                cause: error,
            });
        }

        throw error;
    }
}

function copyInput(value, allowedFields) {
    if (
        !value ||
        typeof value !== 'object' ||
        Array.isArray(value)
    ) {
        throw new BadRequestError();
    }

    const prototype = Object.getPrototypeOf(value);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        throw new BadRequestError();
    }

    const result = Object.create(null);

    for (const field of Reflect.ownKeys(value)) {
        if (
            typeof field !== 'string' ||
            !allowedFields.includes(field)
        ) {
            throw new BadRequestError();
        }

        const descriptor =
            Object.getOwnPropertyDescriptor(
                value,
                field,
            );

        if (
            !descriptor ||
            !Object.hasOwn(descriptor, 'value')
        ) {
            throw new BadRequestError();
        }

        result[field] = descriptor.value;
    }

    return result;
}

function normalizePublicId(value) {
    if (
        typeof value !== 'string' ||
        !UUID_PATTERN.test(value)
    ) {
        throw new BadRequestError();
    }

    return value.toLowerCase();
}

function normalizeBoolean(value) {
    if (
        value === true ||
        value === 'true'
    ) {
        return true;
    }

    if (
        value === false ||
        value === 'false'
    ) {
        return false;
    }

    throw new BadRequestError();
}

function normalizeDate(value) {
    if (
        typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/
            .test(value)
    ) {
        throw new BadRequestError();
    }

    const date = new Date(value);

    const expected = value.replace(
        /(?:\.(\d{1,3}))?Z$/,
        (_, fraction) =>
            `.${(fraction ?? '').padEnd(3, '0')}Z`,
    );

    if (
        !Number.isFinite(date.getTime()) ||
        date.toISOString() !== expected ||
        date.getUTCFullYear() < 1000 ||
        date.getUTCFullYear() > 9999
    ) {
        throw new BadRequestError();
    }

    return date.toISOString();
}

function normalizeDeadline(value) {
    const deadline = normalizeDate(value);

    if (
        Date.parse(deadline) <= Date.now()
    ) {
        throw new BadRequestError();
    }

    return deadline;
}

function assertDateRange(from, to) {
    if (
        from &&
        to &&
        Date.parse(from) >= Date.parse(to)
    ) {
        throw new BadRequestError();
    }
}

function normalizeListQuery(query) {
    const input = copyInput(
        query,
        LIST_FIELDS,
    );

    const pagination = validateInput(
        () => normalizePagination(input),
    );

    if (
        pagination.offset > MAXIMUM_OFFSET
    ) {
        throw new BadRequestError();
    }

    const filters = Object.create(null);

    for (const field of FILTER_FIELDS) {
        if (
            !Object.hasOwn(input, field) ||
            input[field] === undefined
        ) {
            continue;
        }

        const value = input[field];

        switch (field) {
            case 'requestType':
                filters[field] = validateInput(
                    () => assertPrivacyRequestType(
                        value,
                    ),
                );
                break;

            case 'status':
                filters[field] = validateInput(
                    () => assertPrivacyRequestStatus(
                        value,
                    ),
                );
                break;

            case 'clientId':
            case 'assignedAdminId':
                filters[field] = validateInput(
                    () => assertAuditDatabaseId(
                        value,
                    ),
                );
                break;

            case 'unassigned':
            case 'overdue':
                filters[field] =
                    normalizeBoolean(value);
                break;

            case 'from':
            case 'to':
                filters[field] =
                    normalizeDate(value);
                break;

            default:
                throw new BadRequestError();
        }
    }

    if (
        filters.unassigned === true &&
        filters.assignedAdminId != null
    ) {
        throw new BadRequestError();
    }

    assertDateRange(
        filters.from,
        filters.to,
    );

    return {
        pagination,
        filters,
    };
}

function normalizeStatisticsQuery(query) {
    const input = copyInput(
        query,
        ['from', 'to'],
    );

    const from = normalizeDate(input.from);
    const to = normalizeDate(input.to);

    assertDateRange(from, to);

    if (
        Date.parse(to) - Date.parse(from) >
        MAXIMUM_STATISTICS_DAYS * 86400000
    ) {
        throw new BadRequestError();
    }

    return {
        from,
        to,
    };
}

function normalizeManagementInput(
    input,
    operation,
) {
    if (
        typeof input.reasonCode !== 'string' ||
        !/^[A-Z][A-Z0-9_]{0,99}$/
            .test(input.reasonCode)
    ) {
        throw new BadRequestError();
    }

    if (
        typeof input.currentPassword !== 'string' ||
        input.currentPassword.length === 0 ||
        Buffer.byteLength(
            input.currentPassword,
            'utf8',
        ) > 1024 ||
        typeof input.code !== 'string' ||
        !/^\d{6}$/.test(input.code)
    ) {
        throw new BadRequestError();
    }

    return {
        auth: input.auth,
        operation,
        reasonCode: input.reasonCode,
        currentPassword: input.currentPassword,
        code: input.code,
        requestId: input.requestId ?? null,
        ipAddress: input.ipAddress ?? null,
    };
}

async function requireMutableRequest(
    publicId,
    connection,
) {
    const request =
        await lockPrivacyRequestByPublicId(
            publicId,
            connection,
        );

    if (!request) {
        throw new NotFoundError();
    }

    if (
        isTerminalPrivacyRequest(request.status)
    ) {
        throw new ConflictError();
    }

    return request;
}

async function requireRequestDetail(
    publicId,
    connection,
) {
    const request =
        await findPrivacyRequestByPublicId(
            publicId,
            connection,
        );

    if (!request) {
        throw new NotFoundError();
    }

    return serializeAdministratorPrivacyRequestDetail(
        request,
    );
}

async function requireEligibleAdministrator(
    administratorId,
    connection,
) {
    const account = await lockAccount(
        'admin',
        administratorId,
        connection,
    );

    if (
        !account ||
        account.status !== 'active' ||
        account.archived_at != null ||
        Number(account.must_change_password) !== 0
    ) {
        throw new ConflictError();
    }

    const permissions =
        await listEffectivePermissions(
            'admin',
            administratorId,
            connection,
        );

    const canManage = permissions.some(
        (permission) =>
            permission.resource === 'audit' &&
            permission.action === 'manage' &&
            permission.accessScope === 'all',
    );

    const canRead = permissions.some(
        (permission) =>
            permission.resource === 'audit' &&
            permission.action === 'read' &&
            permission.accessScope === 'all',
    );

    if (!canManage || !canRead) {
        throw new ConflictError();
    }

    return account;
}

function requireConfirmedMutation(result) {
    if (
        !result ||
        result.affectedRows !== 1 ||
        result.unchanged === true
    ) {
        throw new ConflictError();
    }

    return result;
}

function requireAllowedTransition(
    request,
    nextStatus,
) {
    if (
        !canTransitionPrivacyRequest(
            request.status,
            nextStatus,
        )
    ) {
        throw new ConflictError();
    }

    if (
        [
            PRIVACY_REQUEST_STATUS.VERIFIED,
            PRIVACY_REQUEST_STATUS.IN_PROGRESS,
            PRIVACY_REQUEST_STATUS.COMPLETED,
        ].includes(nextStatus) &&
        request.assigned_admin_id == null
    ) {
        throw new ConflictError();
    }

    if (
        [
            PRIVACY_REQUEST_STATUS.IN_PROGRESS,
            PRIVACY_REQUEST_STATUS.COMPLETED,
        ].includes(nextStatus) &&
        request.verified_at == null
    ) {
        throw new ConflictError();
    }
}

/**
 * Paginated administrator privacy request listing.
 */

export async function getAdministratorPrivacyRequests({
    auth,
    query = {},
} = {}) {
    const {
        pagination,
        filters,
    } = normalizeListQuery(query);

    return withPrivacyAdministratorRead(
        auth,
        async ({ connection }) => {
            const records =
                await listPrivacyRequests({
                    filters,
                    limit: pagination.limit,
                    offset: pagination.offset,
                }, connection);

            const total =
                await countPrivacyRequests(
                    filters,
                    connection,
                );

            return createPaginatedResult(
                serializeAdministratorPrivacyRequests(
                    records,
                ),
                total,
                pagination,
            );
        },
    );
}

/**
 * Authorized administrator request detail.
 */

export async function getAdministratorPrivacyRequest({
    auth,
    publicId,
} = {}) {
    const id = normalizePublicId(publicId);

    return withPrivacyAdministratorRead(
        auth,
        ({ connection }) =>
            requireRequestDetail(
                id,
                connection,
            ),
    );
}

/**
 * Assign or reassign a privacy request.
 *
 * The assignee must be an active administrator
 * with current audit read and management permissions.
 */

export async function assignAdministratorPrivacyRequest(
    input = {},
) {
    const publicId = normalizePublicId(
        input.publicId,
    );

    const administratorId = validateInput(
        () => assertAuditDatabaseId(
            input.administratorId,
        ),
    );

    const management = normalizeManagementInput(
        input,
        AUDIT_MANAGEMENT_OPERATION
            .ASSIGN_PRIVACY_REQUEST,
    );

    return withAuditManagementMutation(
        management,
        async (context) => {
            const connection =
                getAuditManagementConnection(
                    context,
                );

            await requireEligibleAdministrator(
                administratorId,
                connection,
            );

            const request =
                await requireMutableRequest(
                    publicId,
                    connection,
                );

            if (
                request.assigned_admin_id != null &&
                String(request.assigned_admin_id) ===
                    administratorId
            ) {
                throw new ConflictError();
            }

            requireConfirmedMutation(
                await assignPrivacyRequest({
                    publicId,
                    administratorId,
                }, connection),
            );

            await recordAuditManagementMutation(
                context,
                {
                    resourceId: publicId,
                    affectedCount: 1,
                    changedFieldCount: 1,
                },
            );

            return requireRequestDetail(
                publicId,
                connection,
            );
        },
    );
}

/**
 * Update an open privacy request deadline.
 *
 * Legal deadline calculation remains a separate
 * approved business-policy responsibility.
 */

export async function updateAdministratorPrivacyDeadline(
    input = {},
) {
    const publicId = normalizePublicId(
        input.publicId,
    );

    const dueAt = normalizeDeadline(
        input.dueAt,
    );

    const management = normalizeManagementInput(
        input,
        AUDIT_MANAGEMENT_OPERATION
            .UPDATE_PRIVACY_REQUEST_DEADLINE,
    );

    return withAuditManagementMutation(
        management,
        async (context) => {
            const connection =
                getAuditManagementConnection(
                    context,
                );

            const request =
                await requireMutableRequest(
                    publicId,
                    connection,
                );

            normalizeDeadline(dueAt);

            if (request.due_at != null) {
                const previousDeadline =
                    new Date(
                        request.due_at instanceof Date
                            ? request.due_at.getTime()
                            : String(request.due_at)
                                .replace(' ', 'T')
                                .replace(/Z?$/, 'Z'),
                    );

                if (
                    previousDeadline.getTime() ===
                    Date.parse(dueAt)
                ) {
                    throw new ConflictError();
                }
            }

            requireConfirmedMutation(
                await updatePrivacyRequestDeadline({
                    publicId,
                    dueAt,
                }, connection),
            );

            await recordAuditManagementMutation(
                context,
                {
                    resourceId: publicId,
                    affectedCount: 1,
                    changedFieldCount: 1,
                },
            );

            return requireRequestDetail(
                publicId,
                connection,
            );
        },
    );
}

/**
 * Record an administrator's manual identity
 * verification decision.
 *
 * This operation does not itself perform KYC.
 * Verification evidence must be reviewed separately.
 */

export async function verifyAdministratorPrivacyRequest(
    input = {},
) {
    const publicId = normalizePublicId(
        input.publicId,
    );

    if (
        input.identityVerificationConfirmed !== true
    ) {
        throw new BadRequestError();
    }

    const management = normalizeManagementInput(
        input,
        AUDIT_MANAGEMENT_OPERATION
            .VERIFY_PRIVACY_REQUEST,
    );

    return withAuditManagementMutation(
        management,
        async (context) => {
            const connection =
                getAuditManagementConnection(
                    context,
                );

            const request =
                await requireMutableRequest(
                    publicId,
                    connection,
                );

            if (
                request.status !==
                    PRIVACY_REQUEST_STATUS
                        .AWAITING_VERIFICATION ||
                request.client_id == null ||
                request.verified_at != null
            ) {
                throw new ConflictError();
            }

            requireAllowedTransition(
                request,
                PRIVACY_REQUEST_STATUS.VERIFIED,
            );

            await requireEligibleAdministrator(
                assertAuditDatabaseId(
                    request.assigned_admin_id,
                ),
                connection,
            );

            requireConfirmedMutation(
                await transitionPrivacyRequest({
                    publicId,
                    nextStatus:
                        PRIVACY_REQUEST_STATUS.VERIFIED,
                }, connection),
            );

            await recordAuditManagementMutation(
                context,
                {
                    resourceId: publicId,
                    affectedCount: 1,
                    changedFieldCount: 2,
                },
            );

            return requireRequestDetail(
                publicId,
                connection,
            );
        },
    );
}

/**
 * Controlled administrator lifecycle transition.
 *
 * Identity verification cannot be bypassed through
 * the generic transition operation.
 *
 * Completion records a manually reviewed decision.
 * It never executes erasure or data disposal.
 */

export async function transitionAdministratorPrivacyRequest(
    input = {},
) {
    const publicId = normalizePublicId(
        input.publicId,
    );

    const nextStatus = validateInput(
        () => assertPrivacyRequestStatus(
            input.nextStatus,
        ),
    );

    if (
        nextStatus ===
            PRIVACY_REQUEST_STATUS.VERIFIED
    ) {
        throw new BadRequestError();
    }

    if (
        nextStatus ===
            PRIVACY_REQUEST_STATUS.COMPLETED &&
        input.manualReviewConfirmed !== true
    ) {
        throw new BadRequestError();
    }

    const management = normalizeManagementInput(
        input,
        AUDIT_MANAGEMENT_OPERATION
            .TRANSITION_PRIVACY_REQUEST,
    );

    return withAuditManagementMutation(
        management,
        async (context) => {
            const connection =
                getAuditManagementConnection(
                    context,
                );

            const request =
                await requireMutableRequest(
                    publicId,
                    connection,
                );

            requireAllowedTransition(
                request,
                nextStatus,
            );

            if (
                [
                    PRIVACY_REQUEST_STATUS.IN_PROGRESS,
                    PRIVACY_REQUEST_STATUS.COMPLETED,
                ].includes(nextStatus)
            ) {
                await requireEligibleAdministrator(
                    assertAuditDatabaseId(
                        request.assigned_admin_id,
                    ),
                    connection,
                );
            }

            if (
                nextStatus ===
                    PRIVACY_REQUEST_STATUS.COMPLETED &&
                request.request_type === 'erasure' &&
                input.legalRetentionReviewConfirmed !== true
            ) {
                throw new BadRequestError();
            }

            requireConfirmedMutation(
                await transitionPrivacyRequest({
                    publicId,
                    nextStatus,
                }, connection),
            );

            await recordAuditManagementMutation(
                context,
                {
                    resourceId: publicId,
                    affectedCount: 1,
                    changedFieldCount:
                        isTerminalPrivacyRequest(
                            nextStatus,
                        ) ? 2 : 1,
                },
            );

            return requireRequestDetail(
                publicId,
                connection,
            );
        },
    );
}

/**
 * Administrator privacy request statistics.
 */

export async function getAdministratorPrivacyStatistics({
    auth,
    query = {},
} = {}) {
    const range =
        normalizeStatisticsQuery(query);

    return withPrivacyAdministratorRead(
        auth,
        ({ connection }) =>
            getPrivacyRequestStatistics(
                range,
                connection,
            ),
    );
}
