import {
    assertOutboxEventType,
    assertOutboxAggregateType,
    normalizeOutboxPayload,
} from './outbox.policy.js';

/**
 * One registered handler per versioned event type.
 *
 * Independent subscriber delivery requires a future
 * persistent subscriber-delivery model.
 */
export function createOutboxRegistry() {
    const handlers = new Map();

    let sealed = false;

    function register(eventType, definition) {
        const type = assertOutboxEventType(eventType);

        if (sealed) {
            throw new Error('Outbox registry is sealed.');
        }

        if (handlers.has(type)) {
            throw new Error('Outbox event type already registered.');
        }

        if (
            !definition ||
            typeof definition !== 'object' ||
            Array.isArray(definition) ||
            (
                Object.getPrototypeOf(definition) !== Object.prototype &&
                Object.getPrototypeOf(definition) !== null
            )
        ) {
            throw new TypeError('Invalid outbox handler definition.');
        }

        const allowed = new Set([
            'aggregateType',
            'validatePayload',
            'execute',
            'idempotent',
        ]);

        for (const key of Reflect.ownKeys(definition)) {
            const descriptor =
                Object.getOwnPropertyDescriptor(definition, key);

            if (
                typeof key !== 'string' ||
                !allowed.has(key) ||
                !descriptor ||
                !Object.hasOwn(descriptor, 'value')
            ) {
                throw new TypeError(
                    'Unsupported outbox handler property.',
                );
            }
        }

        for (const key of allowed) {
            if (!Object.hasOwn(definition, key)) {
                throw new TypeError(
                    'Required outbox handler property missing.',
                );
            }
        }

        if (
            typeof definition.validatePayload !== 'function' ||
            typeof definition.execute !== 'function' ||
            definition.idempotent !== true
        ) {
            throw new TypeError(
                'Outbox handler must declare validation and idempotency.',
            );
        }

        const handler = Object.freeze({
            eventType: type,

            aggregateType:
                assertOutboxAggregateType(
                    definition.aggregateType,
                ),

            validatePayload: definition.validatePayload,
            execute: definition.execute,
            idempotent: true,
        });

        handlers.set(type, handler);

        return handler;
    }

    function has(eventType) {
        return handlers.has(
            assertOutboxEventType(eventType),
        );
    }

    function get(eventType) {
        return handlers.get(
            assertOutboxEventType(eventType),
        ) ?? null;
    }

    function requireHandler(eventType) {
        const handler = get(eventType);

        if (!handler) {
            throw new Error('Outbox handler is not registered.');
        }

        return handler;
    }

    async function validateEvent(event) {
        const handler = requireHandler(event.eventType);

        if (
            handler.aggregateType !==
            assertOutboxAggregateType(event.aggregateType)
        ) {
            throw new TypeError(
                'Event aggregate does not match its contract.',
            );
        }

        const payload = normalizeOutboxPayload(event.payload);

        const accepted = await handler.validatePayload(payload);

        if (accepted !== true) {
            throw new TypeError(
                'Outbox event payload validation failed.',
            );
        }

        return payload;
    }

    function list() {
        return Object.freeze(
            [...handlers.keys()].sort(),
        );
    }

    function seal() {
        sealed = true;

        return list();
    }

    function isSealed() {
        return sealed;
    }

    return Object.freeze({
        register,
        has,
        get,
        requireHandler,
        validateEvent,
        list,
        seal,
        isSealed,
    });
}
