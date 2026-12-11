export const RETENTION_RESOURCE = Object.freeze({
    AUDIT_LOGS: 'audit_logs',
    SECURITY_EVENTS: 'security_events',
    DATA_SUBJECT_REQUESTS: 'data_subject_requests',
});

export const RETENTION_DISPOSAL_METHOD = Object.freeze({
    MANUAL_REVIEW: 'manual_review',
    ANONYMIZE: 'anonymize',
    DELETE: 'delete',
});

export const RETENTION_POLICY = Object.freeze({
    minimumRetentionDays: 1,
    maximumRetentionDays: 36500,
    maximumBatchSize: 100,
    defaultBatchSize: 25,
    automaticDisposalEnabled: false,
    requireActivePolicy: true,
    requireLegalReview: true,
    requireLegalHoldCheck: true,
    requireExplicitApproval: true,
    requireTransactionalExecution: true,
    requireDisposalAudit: true,
    preserveUnresolvedSecurityEvents: true,
    preserveOpenPrivacyRequests: true,
    preserveAuditIntegrity: true,
});

export function assertRetentionResource(resourceType) {
    if (
        !Object.values(
            RETENTION_RESOURCE,
        ).includes(resourceType)
    ) {
        throw new TypeError('Unsupported retention resource.');
    }

    return resourceType;
}

export function assertRetentionDays(retentionDays) {
    if (
        !Number.isSafeInteger(retentionDays) ||
        retentionDays <
            RETENTION_POLICY.minimumRetentionDays ||
        retentionDays >
            RETENTION_POLICY.maximumRetentionDays
    ) {
        throw new RangeError('Invalid retention period.');
    }

    return retentionDays;
}

export function assertDisposalMethod(disposalMethod) {
    if (
        !Object.values(
            RETENTION_DISPOSAL_METHOD,
        ).includes(disposalMethod)
    ) {
        throw new TypeError('Unsupported disposal method.');
    }

    return disposalMethod;
}

export function normalizeRetentionPolicy({
    resourceType,
    retentionDays,
    disposalMethod = 'manual_review',
    isActive = false,
}) {
    assertRetentionResource(resourceType);
    assertRetentionDays(retentionDays);
    assertDisposalMethod(disposalMethod);

    if (typeof isActive !== 'boolean') {
        throw new TypeError('Invalid retention policy status.');
    }

    return Object.freeze({
        resourceType,
        retentionDays,
        disposalMethod,
        isActive,
    });
}

export function normalizeRetentionBatchSize(
    batchSize = RETENTION_POLICY.defaultBatchSize,
) {
    if (
        !Number.isSafeInteger(batchSize) ||
        batchSize < 1 ||
        batchSize > RETENTION_POLICY.maximumBatchSize
    ) {
        throw new RangeError('Invalid retention batch size.');
    }

    return batchSize;
}

export function calculateRetentionCutoff(
    retentionDays,
    now = new Date(),
) {
    assertRetentionDays(retentionDays);

    if (
        !(now instanceof Date) ||
        !Number.isFinite(now.getTime())
    ) {
        throw new TypeError('Invalid retention reference date.');
    }

    const cutoff = new Date(
        now.getTime() -
        retentionDays * 86400000,
    );

    if (!Number.isFinite(cutoff.getTime())) {
        throw new RangeError('Invalid retention cutoff.');
    }

    return cutoff;
}

export function assertAutomaticDisposalEnabled() {
    if (!RETENTION_POLICY.automaticDisposalEnabled) {
        throw new Error(
            'Automatic data disposal is disabled.',
        );
    }
}
