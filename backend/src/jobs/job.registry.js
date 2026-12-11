import {
    assertJobType,
} from './job.policy.js';

/**
 * Explicit background job handler registry.
 *
 * Registration is restricted to approved job types.
 * Registry creation does not start background work.
 */

export function createJobRegistry() {
    const handlers = new Map();

    let sealed = false;

    function register(jobType, definition) {
        if (sealed) {
            throw new Error(
                'Job registry is sealed.',
            );
        }

        const type = assertJobType(jobType);

        if (handlers.has(type)) {
            throw new Error(
                'Job handler is already registered.',
            );
        }

        if (
            definition === null ||
            typeof definition !== 'object' ||
            Array.isArray(definition)
        ) {
            throw new TypeError(
                'Invalid job handler definition.',
            );
        }

        const prototype =
            Object.getPrototypeOf(definition);

        if (
            prototype !== Object.prototype &&
            prototype !== null
        ) {
            throw new TypeError(
                'Handler definition must be a plain object.',
            );
        }

        const allowed = new Set([
            'execute',
            'validatePayload',
            'idempotent',
        ]);

        const descriptors =
            Object.getOwnPropertyDescriptors(
                definition,
            );

        for (const key of Reflect.ownKeys(descriptors)) {
            if (
                typeof key !== 'string' ||
                !allowed.has(key)
            ) {
                throw new TypeError(
                    'Unsupported handler definition field.',
                );
            }

            if (
                !Object.hasOwn(
                    descriptors[key],
                    'value',
                )
            ) {
                throw new TypeError(
                    'Handler accessors are prohibited.',
                );
            }
        }

        const execute =
            descriptors.execute?.value;

        const validatePayload =
            descriptors.validatePayload?.value;

        const idempotent =
            descriptors.idempotent?.value;

        if (typeof execute !== 'function') {
            throw new TypeError(
                'Job execute function is required.',
            );
        }

        if (typeof validatePayload !== 'function') {
            throw new TypeError(
                'Job payload validator is required.',
            );
        }

        if (idempotent !== true) {
            throw new TypeError(
                'Job handler must declare idempotency.',
            );
        }

        const handler = Object.freeze({
            jobType: type,
            execute,
            validatePayload,
            idempotent: true,
        });

        handlers.set(type, handler);

        return handler;
    }

    function has(jobType) {
        return handlers.has(
            assertJobType(jobType),
        );
    }

    function get(jobType) {
        return handlers.get(
            assertJobType(jobType),
        ) ?? null;
    }

    function requireHandler(jobType) {
        const handler = get(jobType);

        if (!handler) {
            throw new Error(
                'Job handler is not registered.',
            );
        }

        return handler;
    }

    function list() {
        return Object.freeze(
            Array.from(handlers.keys()).sort(),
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
        list,
        seal,
        isSealed,
    });
}
