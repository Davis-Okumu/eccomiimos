import {
    assertPlainRecord,
    assertCommunicationPublicId,
    normalizeCommunicationDatabaseId,
    normalizeCommunicationRecipient,
} from '../communications.policy.js';

import {
    NEWSLETTER_STATUS,
    NEWSLETTER_TOKEN_PURPOSE,
    NEWSLETTER_LIMITS,
} from './newsletter.constants.js';

export function normalizeNewsletterEmail(value) {
    return normalizeCommunicationRecipient('email', value);
}

export function normalizeNewsletterSubscription(input) {
    assertPlainRecord(input, [
        'email',
        'name',
        'consent',
    ]);

    if (input.consent !== true) {
        throw new TypeError('Explicit newsletter consent required.');
    }

    const email = normalizeNewsletterEmail(input.email);

    let name = null;

    if (input.name != null) {
        if (typeof input.name !== 'string') {
            throw new TypeError('Invalid subscriber name.');
        }

        name = input.name.trim();

        if (
            name.length > NEWSLETTER_LIMITS.maximumNameLength ||
            /[\u0000-\u001f\u007f]/u.test(name)
        ) {
            throw new TypeError('Invalid subscriber name.');
        }

        name = name || null;
    }

    return Object.freeze({
        email,
        name,
        consent: true,
    });
}

export function assertNewsletterStatus(value) {
    if (!Object.values(NEWSLETTER_STATUS).includes(value)) {
        throw new TypeError('Invalid newsletter status.');
    }

    return value;
}

export function assertNewsletterTokenPurpose(value) {
    if (!Object.values(NEWSLETTER_TOKEN_PURPOSE).includes(value)) {
        throw new TypeError('Invalid newsletter token purpose.');
    }

    return value;
}

export function normalizeNewsletterSubscriberId(value) {
    return normalizeCommunicationDatabaseId(value);
}

export function normalizeNewsletterPublicId(value) {
    return assertCommunicationPublicId(value);
}

export function normalizeNewsletterPagination(input = {}) {
    assertPlainRecord(input, [
        'limit',
        'beforePublicId',
        'status',
    ]);

    const limit =
        input.limit ?? NEWSLETTER_LIMITS.defaultPageSize;

    if (
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > NEWSLETTER_LIMITS.maximumPageSize
    ) {
        throw new TypeError('Invalid newsletter page size.');
    }

    return Object.freeze({
        limit,
        beforePublicId:
            input.beforePublicId == null
                ? null
                : normalizeNewsletterPublicId(
                    input.beforePublicId,
                ),
        status:
            input.status == null
                ? null
                : assertNewsletterStatus(input.status),
    });
}

export function requireNewsletterTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.commit !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError('Newsletter transaction required.');
    }

    return connection;
}

export function assertNewsletterMutation(result) {
    if (result?.affectedRows !== 1) {
        throw new Error('Unexpected newsletter mutation count.');
    }

    return result;
}

export function assertNewsletterActivationAllowed() {
    throw new Error('Newsletter activation is locked.');
}
