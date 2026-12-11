/**
 * A first-attempt-only recovery policy.
 *
 * Recovery must never infer that an external request
 * failed merely because its worker stopped responding.
 */
export function classifyBusinessDeliveryRecovery({
    job,
    dispatch,
    now = new Date(),
}) {
    if (
        !job ||
        !(now instanceof Date) ||
        !Number.isFinite(now.getTime())
    ) {
        throw new TypeError(
            'Invalid business delivery recovery context.',
        );
    }

    const attemptCount = Number(job.attempt_count);

    if (
        !Number.isSafeInteger(attemptCount) ||
        attemptCount < 0 ||
        !['leased', 'dispatching'].includes(job.status)
    ) {
        return 'review_required';
    }

    /*
     * A lease with no attempt record and no dispatch
     * commencement is demonstrably undispatched.
     */
    if (
        job.status === 'leased' &&
        attemptCount === 0 &&
        job.dispatch_started_at === null &&
        dispatch === null
    ) {
        if (job.message_status !== 'pending') {
            return 'review_required';
        }

        const expiration = Date.parse(job.expires_at);

        if (!Number.isFinite(expiration)) {
            return 'review_required';
        }

        return expiration <= now.getTime()
            ? 'expired_undispatched'
            : 'release_undispatched';
    }

    /*
     * Once dispatch has commenced, automatic retry
     * is prohibited even if no response was recorded.
     */
    if (
        job.status === 'dispatching' &&
        attemptCount > 0 &&
        job.dispatch_started_at !== null &&
        job.message_status === 'processing' &&
        dispatch?.status === 'dispatching' &&
        Number(dispatch.attempt_number) === attemptCount &&
        String(dispatch.lease_version) ===
            String(job.lease_version) &&
        dispatch.dispatch_started_at !== null &&
        dispatch.provider_message_id === null &&
        dispatch.provider_responded_at === null &&
        dispatch.resolved_at === null
    ) {
        return 'quarantine_uncertain';
    }

    return 'review_required';
}

export function createRecoverySummary() {
    return {
        examined: 0,
        released: 0,
        expired: 0,
        quarantined: 0,
        reviewRequired: 0,
        failed: 0,
    };
}