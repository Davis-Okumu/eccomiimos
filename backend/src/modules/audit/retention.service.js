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
    RETENTION_POLICY,
    assertRetentionResource,
    normalizeRetentionPolicy,
    normalizeRetentionBatchSize,
} from './retention.policy.js';

import {
    listRetentionPolicies,
    findRetentionPolicy,
    lockRetentionPolicy,
    insertRetentionPolicy,
    updateRetentionPolicy,
    setRetentionPolicyStatus,
    listRetentionCandidates,
    countRetentionCandidates,
    getRetentionStatistics,
} from './retention.repository.js';

import {
    withPrivacyAdministratorRead,
} from './privacy-authorization.service.js';

import {
    AUDIT_MANAGEMENT_OPERATION,
    withAuditManagementMutation,
    getAuditManagementConnection,
    recordAuditManagementMutation,
} from './audit-management.transaction.js';

/**
 * Administrative retention application service.
 *
 * Retention activation enables candidate review only.
 *
 * No operation in this service authorizes or executes
 * record deletion, anonymization or physical disposal.
 */

export const RETENTION_SERVICE_POLICY = Object.freeze({
    administratorOnly: true,
    readPermission: 'audit.read',
    managementPermission: 'audit.manage',
    requireCurrentPassword: true,
    requireFreshTotp: true,
    requireTransactionalAudit: true,
    requireActivationApproval: true,
    requireLegalReviewConfirmation: true,
    requireLegalHoldReviewConfirmation: true,
    createInactiveOnly: true,
    editInactiveOnly: true,
    automaticDisposalEnabled: false,
    disposalExecutionAvailable: false,
    maximumBatchSize: RETENTION_POLICY.maximumBatchSize,
});

const POLICY_FIELDS = Object.freeze([
    'resourceType',
    'retentionDays',
    'disposalMethod',
]);

const STATUS_FIELDS = Object.freeze([
    'resourceType',
    'isActive',
    'legalReviewConfirmed',
    'legalHoldReviewConfirmed',
    'activationApproved',
]);

function copyAllowedFields(input, allowedFields) {
    if (
        input === null ||
        typeof input !== 'object' ||
        Array.isArray(input)
    ) {
        throw new BadRequestError();
    }

    const prototype = Object.getPrototypeOf(input);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        throw new BadRequestError();
    }

    const output = Object.create(null);

    for (const key of Reflect.ownKeys(input)) {
        if (
            typeof key !== 'string' ||
            !allowedFields.includes(key)
        ) {
            throw new BadRequestError();
        }

        const descriptor =
            Object.getOwnPropertyDescriptor(input, key);

        if (
            !descriptor ||
            !Object.hasOwn(descriptor, 'value') ||
            !descriptor.enumerable
        ) {
            throw new BadRequestError();
        }

        output[key] = descriptor.value;
    }

    return output;
}

function normalizeInput(operation) {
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

function normalizeResource(resourceType) {
    return normalizeInput(() =>
        assertRetentionResource(resourceType),
    );
}

function normalizePolicyConfiguration(input) {
    const fields = copyAllowedFields(
        input,
        POLICY_FIELDS,
    );

    return normalizeInput(() =>
        normalizeRetentionPolicy({
            resourceType: fields.resourceType,
            retentionDays: fields.retentionDays,
            disposalMethod:
                fields.disposalMethod === undefined
                    ? 'manual_review'
                    : fields.disposalMethod,
            isActive: false,
        }),
    );
}

function normalizeStatusConfiguration(input) {
    const fields = copyAllowedFields(
        input,
        STATUS_FIELDS,
    );

    const resourceType = normalizeResource(
        fields.resourceType,
    );

    if (typeof fields.isActive !== 'boolean') {
        throw new BadRequestError();
    }

    for (const key of [
        'legalReviewConfirmed',
        'legalHoldReviewConfirmed',
        'activationApproved',
    ]) {
        if (
            Object.hasOwn(fields, key) &&
            typeof fields[key] !== 'boolean'
        ) {
            throw new BadRequestError();
        }
    }

    if (fields.isActive) {
        if (
            fields.legalReviewConfirmed !== true ||
            fields.legalHoldReviewConfirmed !== true ||
            fields.activationApproved !== true
        ) {
            throw new BadRequestError();
        }
    }

    return Object.freeze({
        resourceType,
        isActive: fields.isActive,
    });
}

function assertManualReviewOnly() {
    if (
        RETENTION_POLICY.automaticDisposalEnabled ||
        RETENTION_SERVICE_POLICY.automaticDisposalEnabled ||
        RETENTION_SERVICE_POLICY.disposalExecutionAvailable
    ) {
        throw new Error(
            'Retention disposal execution is prohibited.',
        );
    }
}

function requireExistingPolicy(policy) {
    if (!policy) {
        throw new NotFoundError();
    }

    return policy;
}

function requireInactivePolicy(policy) {
    requireExistingPolicy(policy);

    if (policy.isActive !== false) {
        throw new ConflictError();
    }

    return policy;
}

function requireActivePolicy(policy) {
    requireExistingPolicy(policy);

    if (policy.isActive !== true) {
        throw new ConflictError();
    }

    return policy;
}

function assertMutationResult(result) {
    if (
        !result ||
        result.affectedRows !== 1 ||
        typeof result.publicId !== 'string'
    ) {
        throw new ConflictError();
    }

    return result;
}

function projectPolicy(policy) {
    requireExistingPolicy(policy);

    return {
        publicId: policy.publicId,
        resourceType: policy.resourceType,
        retentionDays: policy.retentionDays,
        disposalMethod: policy.disposalMethod,
        isActive: policy.isActive,
        createdAt: policy.createdAt,
        updatedAt: policy.updatedAt,
        reviewOnly: true,
        automaticDisposalEnabled: false,
        disposalAuthorized: false,
        legalHoldReviewRequired: true,
    };
}

function assertPolicyState(
    policy,
    {
        publicId,
        resourceType,
        retentionDays,
        disposalMethod,
        isActive,
    },
) {
    if (
        !policy ||
        policy.publicId !== publicId ||
        policy.resourceType !== resourceType ||
        policy.retentionDays !== retentionDays ||
        policy.disposalMethod !== disposalMethod ||
        policy.isActive !== isActive
    ) {
        throw new Error(
            'Retention policy state verification failed.',
        );
    }

    return policy;
}

function countChangedFields(previous, next) {
    let count = 0;

    if (
        previous.retentionDays !==
        next.retentionDays
    ) {
        count++;
    }

    if (
        previous.disposalMethod !==
        next.disposalMethod
    ) {
        count++;
    }

    return count;
}

/**
 * List all configured retention policies.
 */
export async function getAdministratorRetentionPolicies({
    auth,
} = {}) {
    assertManualReviewOnly();

    return withPrivacyAdministratorRead(
        auth,
        async ({ connection }) => {
            const policies =
                await listRetentionPolicies(connection);

            return {
                items: policies.map(projectPolicy),
                automaticDisposalEnabled: false,
                disposalAuthorized: false,
            };
        },
    );
}

/**
 * Retrieve a policy by its allowlisted resource.
 */
export async function getAdministratorRetentionPolicy({
    auth,
    resourceType,
} = {}) {
    assertManualReviewOnly();

    const resource = normalizeResource(resourceType);

    return withPrivacyAdministratorRead(
        auth,
        async ({ connection }) => {
            const policy =
                await findRetentionPolicy(
                    resource,
                    connection,
                );

            return projectPolicy(policy);
        },
    );
}

/**
 * Create an inactive policy.
 *
 * Creation does not activate candidate review.
 */
export async function createAdministratorRetentionPolicy({
    auth,
    input,
    reasonCode,
    currentPassword,
    code,
    requestId = null,
    ipAddress = null,
} = {}) {
    assertManualReviewOnly();

    const configuration =
        normalizePolicyConfiguration(input);

    return withAuditManagementMutation(
        {
            auth,
            operation:
                AUDIT_MANAGEMENT_OPERATION
                    .CREATE_RETENTION_POLICY,
            reasonCode,
            currentPassword,
            code,
            requestId,
            ipAddress,
        },
        async (context) => {
            const connection =
                getAuditManagementConnection(context);

            const existing =
                await lockRetentionPolicy(
                    configuration.resourceType,
                    connection,
                );

            if (existing) {
                throw new ConflictError();
            }

            const result = assertMutationResult(
                await insertRetentionPolicy(
                    configuration,
                    connection,
                ),
            );

            const created = assertPolicyState(
                await findRetentionPolicy(
                    configuration.resourceType,
                    connection,
                ),
                {
                    ...configuration,
                    publicId: result.publicId,
                },
            );

            await recordAuditManagementMutation(
                context,
                {
                    resourceId: created.publicId,
                    affectedCount: 1,
                    changedFieldCount: 4,
                },
            );

            return projectPolicy(created);
        },
    );
}

/**
 * Replace the configuration of an inactive policy.
 *
 * Active policies must be deactivated separately.
 */
export async function updateAdministratorRetentionPolicy({
    auth,
    input,
    reasonCode,
    currentPassword,
    code,
    requestId = null,
    ipAddress = null,
} = {}) {
    assertManualReviewOnly();

    const configuration =
        normalizePolicyConfiguration(input);

    return withAuditManagementMutation(
        {
            auth,
            operation:
                AUDIT_MANAGEMENT_OPERATION
                    .UPDATE_RETENTION_POLICY,
            reasonCode,
            currentPassword,
            code,
            requestId,
            ipAddress,
        },
        async (context) => {
            const connection =
                getAuditManagementConnection(context);

            const existing = requireInactivePolicy(
                await lockRetentionPolicy(
                    configuration.resourceType,
                    connection,
                ),
            );

            const changedFieldCount =
                countChangedFields(
                    existing,
                    configuration,
                );

            if (changedFieldCount === 0) {
                throw new ConflictError();
            }

            const result = assertMutationResult(
                await updateRetentionPolicy(
                    configuration,
                    connection,
                ),
            );

            if (
                result.publicId !== existing.publicId
            ) {
                throw new Error(
                    'Retention policy identity mismatch.',
                );
            }

            const updated = assertPolicyState(
                await findRetentionPolicy(
                    configuration.resourceType,
                    connection,
                ),
                {
                    ...configuration,
                    publicId: existing.publicId,
                },
            );

            await recordAuditManagementMutation(
                context,
                {
                    resourceId: updated.publicId,
                    affectedCount: 1,
                    changedFieldCount,
                },
            );

            return projectPolicy(updated);
        },
    );
}

/**
 * Activate or deactivate candidate review.
 *
 * Activation requires explicit administrator
 * confirmations. These confirmations do not constitute
 * approval to dispose of any individual record.
 */
export async function changeAdministratorRetentionPolicyStatus({
    auth,
    input,
    reasonCode,
    currentPassword,
    code,
    requestId = null,
    ipAddress = null,
} = {}) {
    assertManualReviewOnly();

    const configuration =
        normalizeStatusConfiguration(input);

    return withAuditManagementMutation(
        {
            auth,
            operation:
                AUDIT_MANAGEMENT_OPERATION
                    .UPDATE_RETENTION_POLICY,
            reasonCode,
            currentPassword,
            code,
            requestId,
            ipAddress,
        },
        async (context) => {
            const connection =
                getAuditManagementConnection(context);

            const existing = requireExistingPolicy(
                await lockRetentionPolicy(
                    configuration.resourceType,
                    connection,
                ),
            );

            if (
                existing.isActive ===
                configuration.isActive
            ) {
                throw new ConflictError();
            }

            const result = assertMutationResult(
                await setRetentionPolicyStatus(
                    configuration,
                    connection,
                ),
            );

            if (
                result.publicId !== existing.publicId
            ) {
                throw new Error(
                    'Retention policy identity mismatch.',
                );
            }

            const updated = assertPolicyState(
                await findRetentionPolicy(
                    configuration.resourceType,
                    connection,
                ),
                {
                    publicId: existing.publicId,
                    resourceType: existing.resourceType,
                    retentionDays: existing.retentionDays,
                    disposalMethod: existing.disposalMethod,
                    isActive: configuration.isActive,
                },
            );

            await recordAuditManagementMutation(
                context,
                {
                    resourceId: updated.publicId,
                    affectedCount: 1,
                    changedFieldCount: 1,
                },
            );

            return projectPolicy(updated);
        },
    );
}

/**
 * Review a bounded batch of age-based candidates.
 *
 * Candidate records are not approved disposal records.
 */
export async function getAdministratorRetentionCandidates({
    auth,
    resourceType,
    batchSize = RETENTION_POLICY.defaultBatchSize,
} = {}) {
    assertManualReviewOnly();

    const resource = normalizeResource(resourceType);

    const limit = normalizeInput(() =>
        normalizeRetentionBatchSize(batchSize),
    );

    return withPrivacyAdministratorRead(
        auth,
        async ({ connection }) => {
            requireActivePolicy(
                await lockRetentionPolicy(
                    resource,
                    connection,
                ),
            );

            const candidates =
                await listRetentionCandidates(
                    {
                        resourceType: resource,
                        batchSize: limit,
                    },
                    connection,
                );

            if (
                candidates.resourceType !== resource ||
                !Array.isArray(candidates.items) ||
                candidates.items.length > limit ||
                candidates.reviewOnly !== true ||
                candidates.disposalAuthorized !== false
            ) {
                throw new Error(
                    'Invalid retention candidate result.',
                );
            }

            return {
                resourceType: candidates.resourceType,
                retentionDays: candidates.retentionDays,
                disposalMethod: candidates.disposalMethod,
                cutoff: candidates.cutoff,
                batchSize: limit,

                items: candidates.items.map((item) => ({
                    publicId: item.publicId,
                    createdAt: item.createdAt,
                    retentionReferenceAt:
                        item.retentionReferenceAt,
                })),

                reviewOnly: true,
                automaticDisposalEnabled: false,
                disposalAuthorized: false,
                legalHoldReviewRequired: true,
            };
        },
    );
}

/**
 * Count candidates independently of candidate listing.
 *
 * Counts are point-in-time review estimates.
 */
export async function getAdministratorRetentionCandidateCount({
    auth,
    resourceType,
} = {}) {
    assertManualReviewOnly();

    const resource = normalizeResource(resourceType);

    return withPrivacyAdministratorRead(
        auth,
        async ({ connection }) => {
            requireActivePolicy(
                await lockRetentionPolicy(
                    resource,
                    connection,
                ),
            );

            const result =
                await countRetentionCandidates(
                    resource,
                    connection,
                );

            return {
                resourceType: resource,
                result,
                reviewOnly: true,
                automaticDisposalEnabled: false,
                disposalAuthorized: false,
            };
        },
    );
}

/**
 * Retrieve aggregate retention review statistics.
 */
export async function getAdministratorRetentionStatistics({
    auth,
} = {}) {
    assertManualReviewOnly();

    return withPrivacyAdministratorRead(
        auth,
        async ({ connection }) => {
            const statistics =
                await getRetentionStatistics(
                    connection,
                );

            return {
                statistics,
                reviewOnly: true,
                automaticDisposalEnabled: false,
                disposalAuthorized: false,
                legalHoldReviewRequired: true,
            };
        },
    );
}
