import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    RETENTION_POLICY,
    assertRetentionResource,
} from './retention.policy.js';

import {
    getRetentionStatistics,
} from './retention.repository.js';

/**
 * Internal background retention monitoring service.
 *
 * This service produces aggregate review information.
 *
 * It does not authorize or execute data disposal.
 * It does not impersonate an administrator.
 * It does not return individual record identifiers.
 */

export const RETENTION_MONITOR_POLICY = Object.freeze({
    reviewOnly: true,
    automaticDisposalEnabled: false,
    disposalAuthorized: false,
    legalHoldReviewRequired: true,
    legalReviewRequired: true,
    explicitApprovalRequired: true,
    aggregateResultsOnly: true,
    preserveUnresolvedSecurityEvents: true,
    preserveOpenPrivacyRequests: true,
    preserveAuditIntegrity: true,
});

function assertReviewOnlyPolicy() {
    if (
        RETENTION_POLICY.automaticDisposalEnabled !== false ||
        RETENTION_POLICY.requireActivePolicy !== true ||
        RETENTION_POLICY.requireLegalReview !== true ||
        RETENTION_POLICY.requireLegalHoldCheck !== true ||
        RETENTION_POLICY.requireExplicitApproval !== true ||
        RETENTION_POLICY.preserveUnresolvedSecurityEvents !== true ||
        RETENTION_POLICY.preserveOpenPrivacyRequests !== true ||
        RETENTION_POLICY.preserveAuditIntegrity !== true
    ) {
        throw new Error(
            'Retention monitoring safety policy is invalid.',
        );
    }
}

function assertNotAborted(signal) {
    if (signal !== undefined && signal !== null) {
        if (
            typeof signal.throwIfAborted !== 'function'
        ) {
            throw new TypeError(
                'Invalid retention monitoring signal.',
            );
        }

        signal.throwIfAborted();
    }
}

function normalizeCount(value) {
    if (
        !Number.isSafeInteger(value) ||
        value < 0
    ) {
        throw new TypeError(
            'Invalid retention monitoring count.',
        );
    }

    return value;
}

function normalizeTimestamp(value) {
    if (typeof value !== 'string') {
        throw new TypeError(
            'Invalid retention monitoring timestamp.',
        );
    }

    const date = new Date(value);

    if (!Number.isFinite(date.getTime())) {
        throw new TypeError(
            'Invalid retention monitoring timestamp.',
        );
    }

    return date.toISOString();
}

function normalizeResourceSummary(resource) {
    if (
        !resource ||
        typeof resource !== 'object' ||
        typeof resource.isActive !== 'boolean' ||
        resource.disposalAuthorized !== false
    ) {
        throw new TypeError(
            'Invalid retention resource summary.',
        );
    }

    const totalRecords = normalizeCount(
        resource.totalRecords,
    );

    const ageBasedCandidates = normalizeCount(
        resource.ageBasedCandidates,
    );

    const reviewCandidates = normalizeCount(
        resource.reviewCandidates,
    );

    if (
        ageBasedCandidates > totalRecords ||
        reviewCandidates > ageBasedCandidates ||
        (
            !resource.isActive &&
            reviewCandidates !== 0
        )
    ) {
        throw new Error(
            'Inconsistent retention candidate counts.',
        );
    }

    return Object.freeze({
        resourceType: assertRetentionResource(
            resource.resourceType,
        ),

        isActive: resource.isActive,

        cutoff: normalizeTimestamp(
            resource.cutoff,
        ),

        totalRecords,
        ageBasedCandidates,
        reviewCandidates,

        reviewRequired:
            resource.isActive &&
            reviewCandidates > 0,

        legalHoldReviewRequired: true,
        disposalAuthorized: false,
    });
}

function normalizeStatistics(statistics) {
    if (
        !statistics ||
        statistics.reviewOnly !== true ||
        statistics.automaticDisposalEnabled !== false ||
        statistics.legalHoldReviewRequired !== true ||
        statistics.legalReviewRequired !== true ||
        statistics.explicitApprovalRequired !== true ||
        !Array.isArray(statistics.resources) ||
        !Array.isArray(statistics.missingPolicies)
    ) {
        throw new Error(
            'Invalid retention statistics contract.',
        );
    }

    const resources = statistics.resources.map(
        normalizeResourceSummary,
    );

    const resourceTypes = new Set(
        resources.map(
            (resource) => resource.resourceType,
        ),
    );

    if (resourceTypes.size !== resources.length) {
        throw new Error(
            'Duplicate retention resource summary.',
        );
    }

    const activeResources = resources.filter(
        (resource) => resource.isActive,
    );

    const missingPolicies =
        statistics.missingPolicies.map(
            assertRetentionResource,
        );

    const totalReviewCandidates =
        activeResources.reduce(
            (total, resource) =>
                normalizeCount(
                    total + resource.reviewCandidates,
                ),
            0,
        );

    if (
        totalReviewCandidates !==
        normalizeCount(
            statistics.totalReviewCandidates,
        )
    ) {
        throw new Error(
            'Retention aggregate count mismatch.',
        );
    }

    if (
        resources.length !==
        normalizeCount(statistics.totalPolicies) ||
        activeResources.length !==
        normalizeCount(statistics.activePolicies)
    ) {
        throw new Error(
            'Retention policy count mismatch.',
        );
    }

    return Object.freeze({
        generatedAt: normalizeTimestamp(
            statistics.generatedAt,
        ),

        totalPolicies: resources.length,

        activePolicies:
            activeResources.length,

        inactivePolicies:
            resources.length -
            activeResources.length,

        totalReviewCandidates,

        resourcesRequiringReview:
            activeResources.filter(
                (resource) => resource.reviewRequired,
            ).length,

        missingPolicies:
            Object.freeze(missingPolicies),

        resources:
            Object.freeze(activeResources),

        reviewOnly: true,
        automaticDisposalEnabled: false,
        disposalAuthorized: false,
        legalHoldReviewRequired: true,
        legalReviewRequired: true,
        explicitApprovalRequired: true,
    });
}

/**
 * Generate a fresh point-in-time retention review.
 *
 * Repository reads share a transaction connection.
 * No retention policy or candidate record is modified.
 */
export async function runRetentionMonitoring({
    signal,
} = {}) {
    assertReviewOnlyPolicy();
    assertNotAborted(signal);

    return withTransaction(
        async (connection) => {
            assertNotAborted(signal);

            const statistics =
                await getRetentionStatistics(
                    connection,
                );

            assertNotAborted(signal);

            const result =
                normalizeStatistics(statistics);

            assertNotAborted(signal);

            return result;
        },
        {
            isolationLevel: TRANSACTION_ISOLATION_LEVELS.REPEATABLE_READ,
        },
    );
}
