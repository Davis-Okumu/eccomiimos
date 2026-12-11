import {
    setTimeout as sleep,
} from 'node:timers/promises';

export async function delay(milliseconds, signal) {
    if (
        !Number.isSafeInteger(milliseconds) ||
        milliseconds < 0 ||
        milliseconds > 2147483647
    ) {
        throw new RangeError('Invalid delay duration.');
    }

    await sleep(milliseconds, undefined, { signal });
}

export async function retryOperation(
    operation,
    {
        attempts = 3,
        initialDelayMs = 250,
        maximumDelayMs = 5000,
        multiplier = 2,
        shouldRetry = () => false,
        signal,
    } = {},
) {
    if (
        typeof operation !== 'function' ||
        typeof shouldRetry !== 'function'
    ) {
        throw new TypeError('Retry callbacks are required.');
    }

    if (
        !Number.isSafeInteger(attempts) ||
        attempts < 1 ||
        attempts > 10 ||
        !Number.isSafeInteger(initialDelayMs) ||
        initialDelayMs < 0 ||
        !Number.isSafeInteger(maximumDelayMs) ||
        maximumDelayMs < initialDelayMs ||
        maximumDelayMs > 60000 ||
        !Number.isFinite(multiplier) ||
        multiplier < 1 ||
        multiplier > 10
    ) {
        throw new RangeError('Invalid retry configuration.');
    }

    let wait = initialDelayMs;

    for (let attempt = 1; attempt <= attempts; attempt++) {
        signal?.throwIfAborted();

        try {
            return await operation({
                attempt,
                signal,
            });
        } catch (error) {
            signal?.throwIfAborted();

            if (
                attempt === attempts ||
                !(await shouldRetry(error, attempt))
            ) {
                throw error;
            }

            await delay(wait, signal);

            wait = Math.min(
                maximumDelayMs,
                Math.round(wait * multiplier),
            );
        }
    }

    throw new Error('Retry operation exhausted.');
}

export async function mapWithConcurrency(
    items,
    mapper,
    concurrency = 5,
) {
    if (
        !Array.isArray(items) ||
        typeof mapper !== 'function'
    ) {
        throw new TypeError('Invalid concurrency inputs.');
    }

    if (
        !Number.isSafeInteger(concurrency) ||
        concurrency < 1 ||
        concurrency > 100
    ) {
        throw new RangeError('Invalid concurrency limit.');
    }

    const results = new Array(items.length);

    let nextIndex = 0;
    let failed = false;
    let firstError;

    async function worker() {
        while (!failed && nextIndex < items.length) {
            const index = nextIndex++;

            try {
                results[index] = await mapper(
                    items[index],
                    index,
                );
            } catch (error) {
                if (!failed) {
                    failed = true;
                    firstError = error;
                }
            }
        }
    }

    await Promise.all(
        Array.from(
            {
                length: Math.min(
                    concurrency,
                    items.length,
                ),
            },
            () => worker(),
        ),
    );

    if (failed) {
        throw firstError;
    }

    return results;
}
