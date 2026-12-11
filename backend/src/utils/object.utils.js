const blockedKeys = new Set([
    '__proto__',
    'prototype',
    'constructor',
]);

export function isPlainObject(value) {
    if (
        value === null ||
        typeof value !== 'object'
    ) {
        return false;
    }

    const prototype = Object.getPrototypeOf(value);

    return (
        prototype === Object.prototype ||
        prototype === null
    );
}

export function pickFields(value, fields) {
    if (
        !isPlainObject(value) ||
        !Array.isArray(fields)
    ) {
        throw new TypeError('Invalid field selection.');
    }

    const result = {};

    for (const field of fields) {
        if (
            typeof field === 'string' &&
            !blockedKeys.has(field) &&
            Object.hasOwn(value, field)
        ) {
            const descriptor =
                Object.getOwnPropertyDescriptor(value, field);

            if (Object.hasOwn(descriptor, 'value')) {
                result[field] = descriptor.value;
            }
        }
    }

    return result;
}

export function omitFields(value, fields) {
    if (
        !isPlainObject(value) ||
        !Array.isArray(fields)
    ) {
        throw new TypeError('Invalid field exclusion.');
    }

    const excluded = new Set([
        ...fields,
        ...blockedKeys,
    ]);

    return pickFields(
        value,
        Object.keys(value).filter(
            (key) => !excluded.has(key),
        ),
    );
}

export function removeUndefinedFields(value) {
    if (!isPlainObject(value)) {
        throw new TypeError('Plain object required.');
    }

    const result = pickFields(value, Object.keys(value));

    for (const key of Object.keys(result)) {
        if (result[key] === undefined) {
            delete result[key];
        }
    }

    return result;
}

export function deepFreeze(value, seen = new WeakSet()) {
    if (
        value === null ||
        typeof value !== 'object' ||
        seen.has(value)
    ) {
        return value;
    }

    if (!isPlainObject(value) && !Array.isArray(value)) {
        throw new TypeError('Only plain objects and arrays are supported.');
    }

    seen.add(value);

    for (const descriptor of Object.values(
        Object.getOwnPropertyDescriptors(value),
    )) {
        if (Object.hasOwn(descriptor, 'value')) {
            deepFreeze(descriptor.value, seen);
        }
    }

    return Object.freeze(value);
}
