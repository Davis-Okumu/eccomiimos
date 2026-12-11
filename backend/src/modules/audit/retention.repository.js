import { randomUUID } from 'node:crypto';

import {
    queryRows,
    queryOne,
    executeMutation,
} from '../../database/query.js';

import {
    RETENTION_RESOURCE,
    RETENTION_POLICY,
    assertRetentionResource,
    normalizeRetentionPolicy,
    normalizeRetentionBatchSize,
    calculateRetentionCutoff,
} from './retention.policy.js';

const POLICY_COLUMNS = `
    public_id,
    resource_type,
    retention_days,
    disposal_method,
    is_active,
    created_at,
    updated_at
`;

const RESOURCE_QUERIES = Object.freeze({
    [RETENTION_RESOURCE.AUDIT_LOGS]: Object.freeze({
        table: 'audit_logs',
        ageColumn: 'created_at',
        protection: '1 = 1',
    }),

    [RETENTION_RESOURCE.SECURITY_EVENTS]: Object.freeze({
        table: 'security_events',
        ageColumn: 'resolved_at',
        protection: 'resolved_at IS NOT NULL',
    }),

    [RETENTION_RESOURCE.DATA_SUBJECT_REQUESTS]: Object.freeze({
        table: 'data_subject_requests',
        ageColumn: 'completed_at',
        protection: `
            completed_at IS NOT NULL
            AND status IN (
                'completed',
                'rejected',
                'cancelled'
            )
        `,
    }),
});

function requireTransactionConnection(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.commit !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'A transaction connection is required.',
        );
    }

    return connection;
}

function assertMutationConfirmed(result) {
    if (result.affectedRows !== 1) {
        throw new Error(
            'Retention policy mutation was not confirmed.',
        );
    }

    return result;
}

function normalizeCount(value) {
    if (
        !['number', 'string', 'bigint']
            .includes(typeof value)
    ) {
        throw new TypeError(
            'Invalid retention record count.',
        );
    }

    if (
        typeof value === 'string' &&
        !/^\d+$/.test(value)
    ) {
        throw new TypeError(
            'Invalid retention record count.',
        );
    }

    const count = Number(value);

    if (
        !Number.isSafeInteger(count) ||
        count < 0
    ) {
        throw new RangeError(
            'Invalid retention record count.',
        );
    }

    return count;
}

function normalizeStoredPolicy(row) {
    if (!row) {
        return null;
    }

    const active = Number(row.is_active);

    if (active !== 0 && active !== 1) {
        throw new TypeError(
            'Invalid stored retention policy status.',
        );
    }

    const normalized = normalizeRetentionPolicy({
        resourceType: row.resource_type,
        retentionDays: Number(row.retention_days),
        disposalMethod: row.disposal_method,
        isActive: active === 1,
    });

    return {
        publicId: row.public_id,
        ...normalized,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        automaticDisposalEnabled: false,
    };
}

function normalizePolicyInput(input) {
    if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input)
    ) {
        throw new TypeError(
            'Invalid retention policy input.',
        );
    }

    const prototype = Object.getPrototypeOf(input);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        throw new TypeError(
            'Invalid retention policy prototype.',
        );
    }

    const allowedFields = [
        'resourceType',
        'retentionDays',
        'disposalMethod',
        'isActive',
    ];

    for (const field of Object.keys(input)) {
        if (!allowedFields.includes(field)) {
            throw new TypeError(
                'Unsupported retention policy field.',
            );
        }
    }

    return normalizeRetentionPolicy(input);
}

function databaseDate(date) {
    if (
        !(date instanceof Date) ||
        !Number.isFinite(date.getTime()) ||
        date.getUTCFullYear() < 1000 ||
        date.getUTCFullYear() > 9999
    ) {
        throw new RangeError(
            'Invalid retention cutoff date.',
        );
    }

    return date
        .toISOString()
        .replace('T', ' ')
        .replace('Z', '');
}

function getResourceQuery(resourceType) {
    const resource = assertRetentionResource(
        resourceType,
    );

    const query = RESOURCE_QUERIES[resource];

    if (!query) {
        throw new TypeError(
            'Unsupported retention resource query.',
        );
    }

    return query;
}

function assertManualReviewOnly() {
    if (RETENTION_POLICY.automaticDisposalEnabled) {
        throw new Error(
            'Retention repository supports manual review only.',
        );
    }
}

async function getActiveReviewPolicy(
    resourceType,
    executor,
) {
    assertManualReviewOnly();

    const policy = await findRetentionPolicy(
        resourceType,
        executor,
    );

    if (!policy || !policy.isActive) {
        throw new Error(
            'An active retention policy is required.',
        );
    }

    return policy;
}

function createReviewContext(policy, now) {
    const query = getResourceQuery(
        policy.resourceType,
    );

    const cutoff = calculateRetentionCutoff(
        policy.retentionDays,
        now,
    );

    return {
        query,
        cutoff,
        cutoffParameter: databaseDate(cutoff),
    };
}

/**
 * Administrator retention policy catalogue.
 *
 * Authorization is enforced by the service layer.
 */
export async function listRetentionPolicies(
    executor,
) {
    const rows = await queryRows(`
        SELECT ${POLICY_COLUMNS}
        FROM data_retention_policies
        ORDER BY resource_type ASC
    `, [], executor);

    return rows.map(normalizeStoredPolicy);
}

/**
 * Retrieve a policy using an allowlisted resource.
 */
export async function findRetentionPolicy(
    resourceType,
    executor,
) {
    const resource = assertRetentionResource(
        resourceType,
    );

    const row = await queryOne(`
        SELECT ${POLICY_COLUMNS}
        FROM data_retention_policies
        WHERE resource_type = ?
        LIMIT 1
    `, [
        resource,
    ], executor);

    return normalizeStoredPolicy(row);
}

/**
 * Lock a policy before changing its configuration.
 */
export async function lockRetentionPolicy(
    resourceType,
    connection,
) {
    requireTransactionConnection(connection);

    const resource = assertRetentionResource(
        resourceType,
    );

    const row = await queryOne(`
        SELECT ${POLICY_COLUMNS}
        FROM data_retention_policies
        WHERE resource_type = ?
        FOR UPDATE
    `, [
        resource,
    ], connection);

    return normalizeStoredPolicy(row);
}

/**
 * Create an inactive retention policy.
 *
 * Activation requires a separate authorized operation.
 * Policy creation never performs data disposal.
 */
export async function insertRetentionPolicy(
    input,
    connection,
) {
    requireTransactionConnection(connection);
    assertManualReviewOnly();

    const policy = normalizePolicyInput(input);

    if (policy.isActive) {
        throw new Error(
            'New retention policies must be inactive.',
        );
    }

    const publicId = randomUUID();

    const result = await executeMutation(`
        INSERT INTO data_retention_policies (
            public_id,
            resource_type,
            retention_days,
            disposal_method,
            is_active
        ) VALUES (
            ?, ?, ?, ?, 0
        )
    `, [
        publicId,
        policy.resourceType,
        policy.retentionDays,
        policy.disposalMethod,
    ], connection);

    assertMutationConfirmed(result);

    return {
        ...result,
        publicId,
        resourceType: policy.resourceType,
    };
}

/**
 * Update an existing inactive retention policy.
 *
 * Active policies must be deactivated before changing
 * their retention period or disposal method.
 *
 * Lifecycle auditing must occur in the same transaction.
 */
export async function updateRetentionPolicy(
    input,
    connection,
) {
    requireTransactionConnection(connection);
    assertManualReviewOnly();

    const policy = normalizePolicyInput(input);

    if (policy.isActive) {
        throw new Error(
            'Policy updates cannot activate retention.',
        );
    }

    const existing = await lockRetentionPolicy(
        policy.resourceType,
        connection,
    );

    if (!existing) {
        throw new Error(
            'Retention policy not found.',
        );
    }

    if (existing.isActive) {
        throw new Error(
            'Deactivate the retention policy before editing.',
        );
    }

    if (
        existing.retentionDays === policy.retentionDays &&
        existing.disposalMethod === policy.disposalMethod
    ) {
        return {
            affectedRows: 0,
            unchanged: true,
            publicId: existing.publicId,
        };
    }

    const result = await executeMutation(`
        UPDATE data_retention_policies
        SET
            retention_days = ?,
            disposal_method = ?
        WHERE resource_type = ?
          AND is_active = 0
    `, [
        policy.retentionDays,
        policy.disposalMethod,
        policy.resourceType,
    ], connection);

    assertMutationConfirmed(result);

    return {
        ...result,
        publicId: existing.publicId,
    };
}

/**
 * Activate or deactivate a policy.
 *
 * Activation permits review queries only.
 * It never enables automatic deletion or anonymization.
 *
 * The service must enforce authorization, legal review,
 * explicit approval and transactional audit recording.
 */
export async function setRetentionPolicyStatus({
    resourceType,
    isActive,
}, connection) {
    requireTransactionConnection(connection);
    assertManualReviewOnly();

    if (typeof isActive !== 'boolean') {
        throw new TypeError(
            'Invalid retention policy status.',
        );
    }

    const existing = await lockRetentionPolicy(
        resourceType,
        connection,
    );

    if (!existing) {
        throw new Error(
            'Retention policy not found.',
        );
    }

    if (existing.isActive === isActive) {
        return {
            affectedRows: 0,
            unchanged: true,
            publicId: existing.publicId,
        };
    }

    const result = await executeMutation(`
        UPDATE data_retention_policies
        SET is_active = ?
        WHERE resource_type = ?
          AND is_active = ?
    `, [
        isActive ? 1 : 0,
        existing.resourceType,
        existing.isActive ? 1 : 0,
    ], connection);

    assertMutationConfirmed(result);

    return {
        ...result,
        publicId: existing.publicId,
        isActive,
        automaticDisposalEnabled: false,
    };
}

/**
 * Identify age-based retention review candidates.
 *
 * These are not approved disposal candidates.
 *
 * SQL identifiers originate exclusively from the
 * frozen internal resource query catalogue.
 *
 * Security events age from their resolution date.
 * Privacy requests age from their closure date.
 * Unresolved events and open requests are excluded.
 */
export async function listRetentionCandidates({
    resourceType,
    batchSize = RETENTION_POLICY.defaultBatchSize,
}, executor) {
    const policy = await getActiveReviewPolicy(
        resourceType,
        executor,
    );

    const limit = normalizeRetentionBatchSize(
        batchSize,
    );

    const context = createReviewContext(
        policy,
        new Date(),
    );

    const { query } = context;

    const rows = await queryRows(`
        SELECT
            public_id,
            created_at,
            ${query.ageColumn} AS retention_reference_at
        FROM ${query.table}
        WHERE (${query.protection})
          AND ${query.ageColumn} < ?
        ORDER BY ${query.ageColumn} ASC, id ASC
        LIMIT ?
    `, [
        context.cutoffParameter,
        limit,
    ], executor);

    return {
        resourceType: policy.resourceType,
        retentionDays: policy.retentionDays,
        disposalMethod: policy.disposalMethod,
        cutoff: context.cutoff.toISOString(),
        batchSize: limit,
        reviewOnly: true,
        disposalAuthorized: false,
        legalHoldReviewRequired: true,
        items: rows.map((row) => ({
            publicId: row.public_id,
            createdAt: row.created_at,
            retentionReferenceAt:
                row.retention_reference_at,
        })),
    };
}

/**
 * Count age-based retention review candidates.
 */
export async function countRetentionCandidates(
    resourceType,
    executor,
) {
    const policy = await getActiveReviewPolicy(
        resourceType,
        executor,
    );

    const context = createReviewContext(
        policy,
        new Date(),
    );

    const { query } = context;

    const row = await queryOne(`
        SELECT COUNT(*) AS total
        FROM ${query.table}
        WHERE (${query.protection})
          AND ${query.ageColumn} < ?
    `, [
        context.cutoffParameter,
    ], executor);

    return {
        resourceType: policy.resourceType,
        cutoff: context.cutoff.toISOString(),
        total: normalizeCount(row?.total),
        reviewOnly: true,
        disposalAuthorized: false,
    };
}

/**
 * Produce a read-only retention management summary.
 *
 * No actor identities, descriptions, IP addresses,
 * audit snapshots or security metadata are returned.
 */
export async function getRetentionStatistics(
    executor,
) {
    assertManualReviewOnly();

    const policies = await listRetentionPolicies(
        executor,
    );

    const now = new Date();

    const resources = [];

    let totalRecords = 0;
    let totalReviewCandidates = 0;
    let activePolicies = 0;

    for (const policy of policies) {
        const context = createReviewContext(
            policy,
            now,
        );

        const { query } = context;

        const row = await queryOne(`
            SELECT
                COUNT(*) AS total,
                COALESCE(
                    SUM(
                        CASE
                            WHEN (${query.protection})
                             AND ${query.ageColumn} < ?
                            THEN 1
                            ELSE 0
                        END
                    ),
                    0
                ) AS age_based_candidates
            FROM ${query.table}
        `, [
            context.cutoffParameter,
        ], executor);

        const total = normalizeCount(
            row?.total,
        );

        const ageBasedCandidates = normalizeCount(
            row?.age_based_candidates,
        );

        if (ageBasedCandidates > total) {
            throw new RangeError(
                'Invalid retention statistics.',
            );
        }

        const reviewCandidates = policy.isActive
            ? ageBasedCandidates
            : 0;

        totalRecords = normalizeCount(
            totalRecords + total,
        );

        totalReviewCandidates = normalizeCount(
            totalReviewCandidates + reviewCandidates,
        );

        if (policy.isActive) {
            activePolicies++;
        }

        resources.push({
            resourceType: policy.resourceType,
            retentionDays: policy.retentionDays,
            disposalMethod: policy.disposalMethod,
            isActive: policy.isActive,
            cutoff: context.cutoff.toISOString(),
            totalRecords: total,
            ageBasedCandidates,
            reviewCandidates,
            remainingRecords:
                total - reviewCandidates,
            disposalAuthorized: false,
        });
    }

    const configuredResources = new Set(
        policies.map((policy) => policy.resourceType),
    );

    const missingPolicies = Object.values(
        RETENTION_RESOURCE,
    ).filter(
        (resource) =>
            !configuredResources.has(resource),
    );

    return {
        generatedAt: now.toISOString(),
        totalPolicies: policies.length,
        activePolicies,
        inactivePolicies:
            policies.length - activePolicies,
        totalRecords,
        totalReviewCandidates,
        missingPolicies,
        automaticDisposalEnabled: false,
        legalHoldReviewRequired: true,
        legalReviewRequired: true,
        explicitApprovalRequired: true,
        reviewOnly: true,
        resources,
    };
}
