export function createOnlinePaymentReconciliation({
    service,
    repository,
    enabled = false,
}) {
    let running = false;

    async function run({
        limit = 25,
        signal,
    } = {}) {
        if (!enabled || running) {
            return {
                processed: 0,
                deferred: 0,
                skipped: true,
            };
        }

        if (
            !service ||
            !repository ||
            !Number.isInteger(limit) ||
            limit < 1 ||
            limit > 100
        ) {
            throw new Error(
                'Invalid reconciliation configuration.',
            );
        }

        running = true;

        let processed = 0;
        let deferred = 0;

        try {
            if (signal?.aborted) {
                return {
                    processed: 0,
                    deferred: 0,
                    skipped: true,
                };
            }

            if (
                typeof repository
                    .recoverInterruptedInitiations ===
                    'function'
            ) {
                await repository
                    .recoverInterruptedInitiations();
            }

            const candidates =
                await repository.getReconciliationCandidates(
                    limit,
                );

            for (const candidate of candidates) {
                if (signal?.aborted) {
                    break;
                }

                try {
                    const result =
                        await service.reconcile(candidate);

                    processed++;

                    if (
                        result.status === 'pending' ||
                        result.status === 'uncertain'
                    ) {
                        await repository.deferReconciliation(
                            candidate.publicId,
                        );

                        deferred++;
                    }
                } catch {
                    // Never initiate another charge during
                    // reconciliation.

                    await repository.deferReconciliation(
                        candidate.publicId,
                    );

                    deferred++;
                }
            }

            return {
                processed,
                deferred,
                skipped: false,
            };
        } finally {
            running = false;
        }
    }

    return Object.freeze({ run });
}
