function readBoolean(environment, key, fallback) {
    const value = environment[key];

    if (value === undefined || value === '') {
        return fallback;
    }

    if (value === 'true') {
        return true;
    }

    if (value === 'false') {
        return false;
    }

    throw new TypeError(
        `Invalid communication setting: ${key}.`,
    );
}

function readInteger(
    environment,
    key,
    fallback,
    minimum,
    maximum,
) {
    const raw = environment[key];

    if (raw === undefined || raw === '') {
        return fallback;
    }

    if (
        typeof raw !== 'string' ||
        !/^[0-9]+$/.test(raw)
    ) {
        throw new TypeError(
            `Invalid communication setting: ${key}.`,
        );
    }

    const value = Number(raw);

    if (
        !Number.isSafeInteger(value) ||
        value < minimum ||
        value > maximum
    ) {
        throw new RangeError(
            `Invalid communication setting: ${key}.`,
        );
    }

    return value;
}

export function readCommunicationBackgroundConfig(
    environment = process.env,
) {
    return Object.freeze({
        enabled: readBoolean(
            environment,
            'COMMUNICATION_BACKGROUND_ENABLED',
            false,
        ),

        intervalMs: readInteger(
            environment,
            'COMMUNICATION_BACKGROUND_INTERVAL_SECONDS',
            30,
            5,
            3600,
        ) * 1000,

        recoveryLimit: readInteger(
            environment,
            'COMMUNICATION_RECOVERY_BATCH_SIZE',
            25,
            1,
            100,
        ),

        queueLimit: readInteger(
            environment,
            'COMMUNICATION_QUEUE_BATCH_SIZE',
            25,
            1,
            100,
        ),

        deliveryLimit: readInteger(
            environment,
            'COMMUNICATION_DELIVERY_BATCH_SIZE',
            10,
            1,
            100,
        ),
    });
}

function safeCount(value) {
    return Number.isSafeInteger(value) && value >= 0
        ? value
        : 0;
}

/**
 * Only aggregate operational counts leave the
 * background communication boundary.
 */
export function summarizeCommunicationOperation(
    operation,
    result,
) {
    const fields = [
        'examined',
        'claimed',
        'queued',
        'accepted',
        'delivered',
        'released',
        'expired',
        'quarantined',
        'blocked',
        'failed',
        'reviewRequired',
        'uncertain',
        'uncertain_recovery_required',
    ];

    const counts = {};

    for (const field of fields) {
        counts[field] = safeCount(result?.[field]);
    }

    return Object.freeze({
        type: 'communication_background_operation',
        operation,
        ...counts,
    });
}

/**
 * Recovery must finish before new queue operations.
 * Settlement uncertainty is never automatically retried.
 */
export async function runCommunicationBackgroundCycle({
    runtime,
    options,
    signal,
    emit = () => {},
}) {
    if (signal?.aborted) {
        return Object.freeze({ skipped: true });
    }

    const recovery =
        await runtime.runRecoveryPass({
            limit: options.recoveryLimit,
            signal,
        });

    emit(
        summarizeCommunicationOperation(
            'recovery',
            recovery,
        ),
    );

    if (
        safeCount(recovery?.failed) > 0 ||
        signal?.aborted
    ) {
        return Object.freeze({
            skipped: false,
            deferred: true,
        });
    }

    const queue =
        await runtime.runQueuePass({
            limit: options.queueLimit,
            signal,
        });

    emit(
        summarizeCommunicationOperation(
            'queue',
            queue,
        ),
    );

    if (
        safeCount(queue?.failed) > 0 ||
        signal?.aborted
    ) {
        return Object.freeze({
            skipped: false,
            deferred: true,
        });
    }

    const delivery =
        await runtime.runDeliveryPass({
            limit: options.deliveryLimit,
            signal,
        });

    emit(
        summarizeCommunicationOperation(
            'delivery',
            delivery,
        ),
    );

    return Object.freeze({
        skipped: false,
        deferred: false,
    });
}