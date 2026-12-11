export const MAX_INBOX_ATTEMPTS = 10;

export function classifyProcessingFailure(error) {
    const message = String(error?.message ?? '');

    const retryable = new Set([
        'Payment correlation pending.',
        'Payment state not ready for processing.',
    ]);

    if (retryable.has(message)) {
        return Object.freeze({
            retryable: true,
            code: 'CORRELATION_PENDING',
        });
    }

    if (message === 'Stored webhook integrity mismatch.') {
        return Object.freeze({
            retryable: false,
            code: 'INTEGRITY_MISMATCH',
        });
    }

    if (
        message === 'Conflicting mobile callback evidence.' ||
        message === 'Mobile callback correlation failed.'
    ) {
        return Object.freeze({
            retryable: false,
            code: 'EVIDENCE_CONFLICT',
        });
    }

    // Unexpected database or infrastructure errors must
    // roll back rather than be misclassified as event failures.
    return null;
}

export function nextFailureDisposition({
    attemptCount,
    retryable,
}) {
    if (
        !Number.isInteger(attemptCount) ||
        attemptCount < 0 ||
        attemptCount >= MAX_INBOX_ATTEMPTS
    ) {
        throw new Error('Invalid inbox attempt count.');
    }

    const nextAttempt = attemptCount + 1;

    return Object.freeze({
        attemptCount: nextAttempt,
        quarantined:
            retryable !== true ||
            nextAttempt >= MAX_INBOX_ATTEMPTS,
    });
}

export function assertProcessingLimit(limit) {
    if (
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 100
    ) {
        throw new Error('Invalid payment processing limit.');
    }

    return limit;
}