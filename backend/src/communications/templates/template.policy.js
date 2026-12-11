import {
    COMMUNICATION_CHANNEL,
    COMMUNICATION_LIMITS,
} from '../communications.constants.js';

import {
    assertPlainRecord,
    assertCommunicationChannel,
    assertCommunicationSubject,
    assertCommunicationBody,
    assertTemplateCode,
} from '../communications.policy.js';

import {
    normalizeCommunicationLocale,
} from './locale.policy.js';

const VARIABLE_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

const RESERVED_VARIABLES = new Set([
    '__proto__',
    'prototype',
    'constructor',
]);

export function assertTemplateVariableName(value) {
    if (
        typeof value !== 'string' ||
        !VARIABLE_PATTERN.test(value) ||
        RESERVED_VARIABLES.has(value)
    ) {
        throw new TypeError('Invalid template variable name.');
    }

    return value;
}

export function extractTemplateVariables(template) {
    if (typeof template !== 'string') {
        throw new TypeError('Invalid template source.');
    }

    if (
        Buffer.byteLength(template, 'utf8') >
        COMMUNICATION_LIMITS.bodyBytes
    ) {
        throw new TypeError('Template source exceeds allowed size.');
    }

    const pattern = /\{\{\s*([A-Za-z][A-Za-z0-9_]{0,63})\s*\}\}/g;
    const names = new Set();
    let count = 0;

    const remainder = template.replace(pattern, (_, name) => {
        assertTemplateVariableName(name);
        names.add(name);
        count += 1;

        if (
            count > COMMUNICATION_LIMITS.placeholderCount ||
            names.size > COMMUNICATION_LIMITS.variableCount
        ) {
            throw new TypeError('Template variable limit exceeded.');
        }

        return '';
    });

    if (remainder.includes('{{') || remainder.includes('}}')) {
        throw new TypeError('Unsupported template expression.');
    }

    return Object.freeze([...names]);
}

export function normalizeTemplateVariables(value) {
    assertPlainRecord(value);

    const keys = Object.keys(value);

    if (keys.length > COMMUNICATION_LIMITS.variableCount) {
        throw new TypeError('Too many template variables.');
    }

    const result = Object.create(null);
    let totalBytes = 0;

    for (const key of keys) {
        assertTemplateVariableName(key);

        const raw = value[key];

        if (
            typeof raw !== 'string' &&
            typeof raw !== 'boolean' &&
            !(typeof raw === 'number' && Number.isFinite(raw))
        ) {
            throw new TypeError('Unsupported template variable value.');
        }

        const text = String(raw);

        if (
            text.length > COMMUNICATION_LIMITS.variableValueLength ||
            /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)
        ) {
            throw new TypeError('Invalid template variable value.');
        }

        totalBytes += Buffer.byteLength(text, 'utf8');

        if (totalBytes > COMMUNICATION_LIMITS.bodyBytes) {
            throw new TypeError('Template variable payload too large.');
        }

        result[key] = text;
    }

    return Object.freeze(result);
}

export function normalizeCommunicationTemplate(value) {
    assertPlainRecord(value, [
        'code',
        'channel',
        'locale',
        'subjectTemplate',
        'bodyTemplate',
        'isActive',
    ]);

    const code = assertTemplateCode(value.code);
    const channel = assertCommunicationChannel(value.channel);
    const locale = normalizeCommunicationLocale(value.locale);

    if (typeof value.isActive !== 'boolean') {
        throw new TypeError('Invalid template activation state.');
    }

    const bodyTemplate = assertCommunicationBody(
        channel,
        value.bodyTemplate,
    );

    let subjectTemplate = null;

    if (
        value.subjectTemplate !== null &&
        value.subjectTemplate !== undefined
    ) {
        if (channel === COMMUNICATION_CHANNEL.SMS) {
            throw new TypeError('SMS templates cannot contain a subject.');
        }

        subjectTemplate = assertCommunicationSubject(
            value.subjectTemplate,
        );
    }

    if (
        channel === COMMUNICATION_CHANNEL.EMAIL &&
        subjectTemplate === null
    ) {
        throw new TypeError('Email templates require a subject.');
    }

    const requiredVariables = Object.freeze([
        ...new Set([
            ...extractTemplateVariables(bodyTemplate),
            ...(subjectTemplate === null
                ? []
                : extractTemplateVariables(subjectTemplate)),
        ]),
    ]);

    if (requiredVariables.length > COMMUNICATION_LIMITS.variableCount) {
        throw new TypeError('Combined template variable limit exceeded.');
    }

    return Object.freeze({
        code,
        channel,
        locale,
        subjectTemplate,
        bodyTemplate,
        isActive: value.isActive,
        requiredVariables,
    });
}
