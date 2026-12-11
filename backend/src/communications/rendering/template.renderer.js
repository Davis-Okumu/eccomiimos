import {
    COMMUNICATION_CHANNEL,
    COMMUNICATION_LIMITS,
} from '../communications.constants.js';

import {
    assertCommunicationSubject,
    assertCommunicationBody,
} from '../communications.policy.js';

import {
    normalizeCommunicationTemplate,
    normalizeTemplateVariables,
} from '../templates/template.policy.js';

const HTML_ENTITIES = Object.freeze({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
});

export function escapeCommunicationHtml(value) {
    if (typeof value !== 'string') {
        throw new TypeError('Expected text for HTML escaping.');
    }

    return value.replace(
        /[&<>"']/g,
        (character) => HTML_ENTITIES[character],
    );
}

function interpolate(template, variables, maximumBytes) {
    const pattern = /\{\{\s*([A-Za-z][A-Za-z0-9_]{0,63})\s*\}\}/g;

    let bytes = 0;
    let previousIndex = 0;
    const segments = [];

    function append(text) {
        bytes += Buffer.byteLength(text, 'utf8');

        if (bytes > maximumBytes) {
            throw new TypeError('Rendered template exceeds allowed size.');
        }

        segments.push(text);
    }

    for (const match of template.matchAll(pattern)) {
        append(template.slice(previousIndex, match.index));

        const name = match[1];

        if (!Object.hasOwn(variables, name)) {
            throw new TypeError('Required template variable missing.');
        }

        append(variables[name]);
        previousIndex = match.index + match[0].length;
    }

    append(template.slice(previousIndex));

    return segments.join('');
}

export function renderCommunicationTemplate({
    template,
    variables = {},
}) {
    const normalized = normalizeCommunicationTemplate(template);

    if (!normalized.isActive) {
        throw new TypeError('Communication template is inactive.');
    }

    const values = normalizeTemplateVariables(variables);

    for (const key of normalized.requiredVariables) {
        if (!Object.hasOwn(values, key)) {
            throw new TypeError('Required template variable missing.');
        }
    }

    for (const key of Object.keys(values)) {
        if (!normalized.requiredVariables.includes(key)) {
            throw new TypeError('Unexpected template variable.');
        }
    }

    const subject = normalized.subjectTemplate === null
        ? null
        : assertCommunicationSubject(
            interpolate(
                normalized.subjectTemplate,
                values,
                COMMUNICATION_LIMITS.subjectLength * 4,
            ),
        );

    const text = assertCommunicationBody(
        normalized.channel,
        interpolate(
            normalized.bodyTemplate,
            values,
            COMMUNICATION_LIMITS.bodyBytes,
        ),
    );

    let html = null;

    if (normalized.channel === COMMUNICATION_CHANNEL.EMAIL) {
        const escaped = escapeCommunicationHtml(text)
            .replace(/\r\n|\r|\n/g, '<br>');

        html = `<div>${escaped}</div>`;

        if (
            Buffer.byteLength(html, 'utf8') >
            COMMUNICATION_LIMITS.bodyBytes * 6
        ) {
            throw new TypeError('Rendered HTML exceeds allowed size.');
        }
    }

    return Object.freeze({
        code: normalized.code,
        channel: normalized.channel,
        locale: normalized.locale,
        subject,
        text,
        html,
    });
}
