import {
    OUTBOX_ACTIVATION_POLICY,
} from './outbox.constants.js';

import {
    normalizeOutboxPublication,
} from './outbox.policy.js';

import {
    insertOutboxEvent,
} from './outbox.repository.js';

function assertRegistry(registry) {
    if (
        !registry ||
        typeof registry.isSealed !== 'function' ||
        typeof registry.validateEvent !== 'function'
    ) {
        throw new TypeError('Invalid outbox registry.');
    }

    return registry;
}

function assertTransactionConnection(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.commit !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'An originating transaction connection is required.',
        );
    }

    return connection;
}

function projectPublication(event) {
    return Object.freeze({
        publicId: event.publicId,
        eventType: event.eventType,
        aggregateType: event.aggregateType,
        aggregateId: event.aggregateId,
        status: event.status,
        availableAt: event.availableAt,
    });
}

/**
 * Publishes events inside an existing business transaction.
 *
 * The caller owns transaction commit and rollback.
 * This publisher never creates an independent transaction.
 *
 * Stable public identifiers must be reused when retrying
 * the same logical publication.
 */
export function createOutboxPublisher({ registry } = {}) {
    const eventRegistry = assertRegistry(registry);

    let accepting = true;
    let activePublications = 0;

    async function publish(input, connection) {
        if (!OUTBOX_ACTIVATION_POLICY.publicationReady) {
            throw new Error(
                'Outbox publication is not authorized.',
            );
        }

        if (!accepting) {
            throw new Error(
                'Outbox publisher is shutting down.',
            );
        }

        if (!eventRegistry.isSealed()) {
            throw new Error(
                'Outbox registry must be sealed.',
            );
        }

        const executor =
            assertTransactionConnection(connection);

        const event =
            normalizeOutboxPublication(input);

        activePublications++;

        try {
            const payload =
                await eventRegistry.validateEvent(event);

            if (!accepting) {
                throw new Error(
                    'Outbox publisher is shutting down.',
                );
            }

            const result = await insertOutboxEvent(
                {
                    ...event,
                    payload,
                },
                executor,
            );

            if (!result || !result.event) {
                throw new Error(
                    'Outbox publication result is invalid.',
                );
            }

            // A duplicate may refer to an already processed event.
            // affectedRows does not reliably indicate creation.
            return projectPublication(result.event);
        } finally {
            activePublications--;
        }
    }

    function stopAccepting() {
        accepting = false;

        return getState();
    }

    function getState() {
        return Object.freeze({
            publicationReady:
                OUTBOX_ACTIVATION_POLICY.publicationReady,
            accepting,
            activePublications,
            registrySealed: eventRegistry.isSealed(),
        });
    }

    return Object.freeze({
        publish,
        stopAccepting,
        getState,
    });
}
