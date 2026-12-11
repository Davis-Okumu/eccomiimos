import { createHash } from 'node:crypto';

import {
    BUSINESS_NOTIFICATION_REGISTRY,
} from './business-notification.policy.js';

const UUID =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const BUSINESS_DRAFT_POLICY = Object.freeze({
    version: 1,
    channels: Object.freeze(['email', 'sms']),
    externalDeliveryAuthorized: false,
    automaticMaterializationEnabled: false,
    queueMutationAuthorized: false,
});

export function createBusinessDraftPublicId(
    eventPublicId,
    channel,
) {
    if (
        typeof eventPublicId !== 'string' ||
        !UUID.test(eventPublicId) ||
        !BUSINESS_DRAFT_POLICY.channels.includes(channel)
    ) {
        throw new TypeError(
            'Invalid protected message identity.',
        );
    }

    const digest = createHash('sha256')
        .update(JSON.stringify([
            'eccomiimos-business-draft-v1',
            eventPublicId,
            channel,
        ]))
        .digest('hex');

    return [
        digest.slice(0, 8),
        digest.slice(8, 12),
        `8${digest.slice(13, 16)}`,
        `8${digest.slice(17, 20)}`,
        digest.slice(20, 32),
    ].join('-');
}

/**
 * Only controlled notification content is supplied here.
 *
 * Arbitrary template variables from HTTP requests, emails,
 * financial details or administrative notes are not accepted.
 *
 * Templates requiring other variables fail closed until
 * an authoritative domain-specific mapping is implemented.
 */
export function resolveBusinessDraftVariables(
    event,
    template,
    domainVariables = {},
) {
    if (
        !event ||
        !Object.hasOwn(
            BUSINESS_NOTIFICATION_REGISTRY,
            event.eventName,
        ) ||
        typeof event.subjectPublicId !== 'string' ||
        !UUID.test(event.subjectPublicId)
    ) {
        throw new TypeError(
            'Invalid business template context.',
        );
    }

    if (
        !template ||
        typeof template.bodyTemplate !== 'string' ||
        (
            template.subjectTemplate !== null &&
            typeof template.subjectTemplate !== 'string'
        )
    ) {
        throw new TypeError(
            'Invalid protected communication template.',
        );
    }

    const definition =
        BUSINESS_NOTIFICATION_REGISTRY[event.eventName];

    const controlled = {
        notification_title: definition.title,
        notification_body: definition.body,
        subject_public_id: event.subjectPublicId,
        target_path: definition.targetPath,
    };

    if (
        !domainVariables ||
        typeof domainVariables !== 'object' ||
        Array.isArray(domainVariables)
    ) {
        throw new TypeError(
            'Invalid authoritative business variables.',
        );
    }

    for (const [key, value] of Object.entries(domainVariables)) {
        if (
            !['reference', 'appointment_date'].includes(key) ||
            typeof value !== 'string' ||
            !value.trim() ||
            value.length > 190 ||
            /[\r\n\0]/.test(value)
        ) {
            throw new Error(
                'Invalid authoritative template variable.',
            );
        }

        controlled[key] = value.trim();
    }

    Object.freeze(controlled);

    const content = [
        template.subjectTemplate ?? '',
        template.bodyTemplate,
    ].join('\n');

    const matches = [
        ...content.matchAll(
            /\{\{\s*([A-Za-z][A-Za-z0-9_]*)\s*\}\}/g,
        ),
    ];

    const unresolved = content.replace(
        /\{\{\s*([A-Za-z][A-Za-z0-9_]*)\s*\}\}/g,
        '',
    );

    if (
        unresolved.includes('{{') ||
        unresolved.includes('}}')
    ) {
        throw new Error(
            'Unsupported communication template expression.',
        );
    }

    const variables = Object.create(null);

    for (const match of matches) {
        const name = match[1];

        if (!Object.hasOwn(controlled, name)) {
            throw new Error(
                'Authoritative template variable unavailable.',
            );
        }

        variables[name] = controlled[name];
    }

    return Object.freeze(variables);
}

export function normalizeBusinessDraftSchedule(
    schedule,
    now = new Date(),
) {
    const scheduled = Date.parse(schedule?.scheduledAt);
    const expires = Date.parse(schedule?.expiresAt);
    const current = now.getTime();

    if (
        !Number.isFinite(scheduled) ||
        !Number.isFinite(expires) ||
        !Number.isFinite(current) ||
        scheduled > current ||
        expires <= current ||
        expires <= scheduled ||
        expires - scheduled > 72 * 60 * 60 * 1000
    ) {
        throw new Error(
            'Invalid or expired business communication window.',
        );
    }

    return Object.freeze({
        scheduledAt: new Date(scheduled).toISOString(),
        expiresAt: new Date(expires).toISOString(),
    });
}