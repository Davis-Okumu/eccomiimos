import { randomUUID } from 'node:crypto';

import { config } from '../../config/env.js';

import {
    encryptText,
    decryptText,
} from '../../utils/crypto.utils.js';

import {
    normalizeEmail,
    isValidEmail,
} from '../../utils/email.utils.js';

import {
    ServiceUnavailableError,
} from '../../errors/index.js';

import {
    getIdentityTables,
} from './auth.repository.js';

import {
    AUTH_DELIVERY_TYPES,
    AUTH_DELIVERY_POLICY,
    isAuthDeliveryType,
    isCredentialDeliveryType,
} from './auth-delivery.constants.js';

import {
    insertAuthDeliveryMessage,
    cancelPendingAuthDeliveries,
} from './auth-delivery.repository.js';

import {
    renderEmailVerificationMessage,
    renderPasswordChangedMessage,
    renderPasswordResetMessage,
} from './auth-delivery.templates.js';


import {
    assertPasswordResetActorType,
    getPasswordResetPolicy,
    isPasswordResetToken,
} from './password-reset.policy.js';

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function'
    ) {
        throw new TypeError(
            'A transaction connection is required.',
        );
    }
}

function createEncryptionContext({
    messageId,
    actorType,
    accountId,
    messageType,
    recipient,
    subject,
}) {
    getIdentityTables(actorType);

    if (
        !isAuthDeliveryType(messageType) ||
        !/^[1-9]\d*$/.test(String(accountId)) ||
        typeof messageId !== 'string' ||
        !/^[a-f0-9-]{36}$/i.test(messageId)
    ) {
        throw new TypeError(
            'Invalid authentication delivery context.',
        );
    }

    return JSON.stringify([
        'auth-delivery',
        AUTH_DELIVERY_POLICY.payloadVersion,
        messageId,
        actorType,
        String(accountId),
        messageType,
        recipient,
        subject,
    ]);
}

function validateRenderedMessage(message) {
    if (
        !message ||
        !isAuthDeliveryType(message.messageType) ||
        typeof message.subject !== 'string' ||
        message.subject.length === 0 ||
        message.subject.length > 500 ||
        /[\r\n]/.test(message.subject) ||
        typeof message.text !== 'string' ||
        typeof message.html !== 'string'
    ) {
        throw new TypeError(
            'Invalid rendered authentication email.',
        );
    }
}

export async function queueAuthEmail({
    actorType,
    accountId,
    recipient,
    message,
    referenceId = null,
    ttlSeconds,
    priority,
    replacePending = false,
}, connection) {
    requireTransaction(connection);
    getIdentityTables(actorType);

    if (!config.email.enabled) {
        throw new ServiceUnavailableError(
            'Authentication email delivery is unavailable.',
        );
    }

    validateRenderedMessage(message);

    const destination = normalizeEmail(recipient);

    if (
        typeof destination !== 'string' ||
        destination.length > 254 ||
        !isValidEmail(destination)
    ) {
        throw new TypeError(
            'Invalid authentication email recipient.',
        );
    }

    if (
        !Number.isSafeInteger(ttlSeconds) ||
        ttlSeconds < 1 ||
        ttlSeconds >
            AUTH_DELIVERY_POLICY.maximumLifetimeSeconds
    ) {
        throw new TypeError(
            'Invalid authentication email lifetime.',
        );
    }

    if (
        isCredentialDeliveryType(message.messageType) &&
        (
            typeof referenceId !== 'string' ||
            !/^[a-f0-9-]{36}$/i.test(referenceId)
        )
    ) {
        throw new TypeError(
            'Credential delivery requires a challenge reference.',
        );
    }

    if (
        referenceId !== null &&
        (
            typeof referenceId !== 'string' ||
            !/^[a-f0-9-]{36}$/i.test(referenceId)
        )
    ) {
        throw new TypeError(
            'Invalid authentication delivery reference.',
        );
    }

    const messageId = randomUUID();

    const context = {
        messageId,
        actorType,
        accountId,
        messageType: message.messageType,
        recipient: destination,
        subject: message.subject,
    };

    const payload = {
        version: AUTH_DELIVERY_POLICY.payloadVersion,
        messageId,
        actorType,
        accountId: String(accountId),
        messageType: message.messageType,
        recipient: destination,
        referenceId,
        subject: message.subject,
        text: message.text,
        html: message.html,
    };

    const serialized = JSON.stringify(payload);

    if (
        Buffer.byteLength(serialized, 'utf8') >
        AUTH_DELIVERY_POLICY.maximumPayloadBytes
    ) {
        throw new TypeError(
            'Authentication email payload is too large.',
        );
    }

    const encryptedPayload = encryptText(
        serialized,
        config.security.encryptionKey,
        createEncryptionContext(context),
    );

    if (replacePending) {
        await cancelPendingAuthDeliveries({
            actorType,
            accountId,
            messageType: message.messageType,
        }, connection);
    }

    const result = await insertAuthDeliveryMessage({
        ...context,
        encryptedPayload,
        priority,
        ttlSeconds,
    }, connection);

    if (result.affectedRows !== 1) {
        throw new ServiceUnavailableError(
            'Authentication email could not be queued.',
        );
    }

    // Never return the email body, verification code,
    // reset token or encrypted payload to a controller.

    return Object.freeze({
        messageId,
        queued: true,
    });
}

export function queueEmailVerification({
    actorType,
    accountId,
    firstName,
    recipient,
    challengeId,
    code,
    ttlSeconds,
}, connection) {
    const message = renderEmailVerificationMessage({
        actorType,
        firstName,
        code,
        ttlSeconds,
    });

    return queueAuthEmail({
        actorType,
        accountId,
        recipient,
        message,
        referenceId: challengeId,
        ttlSeconds,
        priority:
            AUTH_DELIVERY_POLICY.priorities.verification,
        replacePending: true,
    }, connection);
}

export function queuePasswordChangedNotification({
    actorType,
    accountId,
    firstName,
    recipient,
}, connection) {
    const message = renderPasswordChangedMessage({
        actorType,
        firstName,
    });

    return queueAuthEmail({
        actorType,
        accountId,
        recipient,
        message,
        ttlSeconds: 86400,
        priority:
            AUTH_DELIVERY_POLICY.priorities.passwordChanged,
        replacePending: false,
    }, connection);
}

/**
 * Internal delivery-worker contract.
 *
 * This function must never be exposed through an API.
 * The worker must separately verify message status,
 * expiration and current credential validity.
 */
export function decryptAuthDeliveryPayload(row) {
    if (
        !row ||
        row.channel !== 'email' ||
        !isAuthDeliveryType(row.message_type) ||
        typeof row.encrypted_payload !== 'string'
    ) {
        throw new TypeError(
            'Invalid authentication delivery record.',
        );
    }

    const hasAdministrator =
        row.administrator_id !== null &&
        row.administrator_id !== undefined;

    const hasClient =
        row.client_id !== null &&
        row.client_id !== undefined;

    if (hasAdministrator === hasClient) {
        throw new TypeError(
            'Invalid authentication delivery ownership.',
        );
    }

    const actorType =
        hasAdministrator ? 'admin' : 'client';

    const accountId = String(
        hasAdministrator
            ? row.administrator_id
            : row.client_id,
    );

    const context = {
        messageId: row.public_id,
        actorType,
        accountId,
        messageType: row.message_type,
        recipient: row.recipient,
        subject: row.subject,
    };

    let payload;

    try {
        const decrypted = decryptText(
            row.encrypted_payload,
            config.security.encryptionKey,
            createEncryptionContext(context),
        );

        payload = JSON.parse(decrypted);
    } catch {
        throw new Error(
            'Authentication delivery payload could not be opened.',
        );
    }

    if (
        !payload ||
        payload.version !==
            AUTH_DELIVERY_POLICY.payloadVersion ||
        payload.messageId !== context.messageId ||
        payload.actorType !== actorType ||
        payload.accountId !== accountId ||
        payload.messageType !== context.messageType ||
        payload.recipient !== context.recipient ||
        payload.subject !== context.subject ||
        typeof payload.text !== 'string' ||
        typeof payload.html !== 'string'
    ) {
        throw new Error(
            'Authentication delivery payload validation failed.',
        );
    }

    if (
        isCredentialDeliveryType(payload.messageType) &&
        (
            typeof payload.referenceId !== 'string' ||
            !/^[a-f0-9-]{36}$/i.test(payload.referenceId)
        )
    ) {
        throw new Error(
            'Authentication delivery reference is invalid.',
        );
    }

    return Object.freeze({
        messageId: payload.messageId,
        actorType,
        accountId,
        messageType: payload.messageType,
        referenceId: payload.referenceId,
        recipient: payload.recipient,
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
    });
}


/**
 * Build a recovery URL exclusively from trusted
 * application configuration.
 *
 * The token is placed in the fragment rather than
 * the query string to reduce server-log exposure.
 */
export function createPasswordResetUrl(
    actorType,
    token,
) {
    assertPasswordResetActorType(actorType);

    if (!isPasswordResetToken(token)) {
        throw new TypeError(
            'Invalid password recovery token.',
        );
    }

    const frontendUrl =
        actorType === 'admin'
            ? config.frontend.adminUrl
            : config.frontend.publicUrl;

    let baseUrl;

    try {
        baseUrl = new URL(frontendUrl);
    } catch {
        throw new ServiceUnavailableError(
            'Password recovery frontend is unavailable.',
        );
    }

    const localDevelopmentHost = [
        'localhost',
        '127.0.0.1',
        '[::1]',
    ].includes(baseUrl.hostname);

    const allowedProtocol =
        baseUrl.protocol === 'https:' ||
        (
            config.app.environment !== 'production' &&
            baseUrl.protocol === 'http:' &&
            localDevelopmentHost
        );

    if (
        !allowedProtocol ||
        baseUrl.username ||
        baseUrl.password ||
        baseUrl.search ||
        baseUrl.hash
    ) {
        throw new ServiceUnavailableError(
            'Password recovery frontend configuration is invalid.',
        );
    }

    // Preserve a configured frontend base path.
    // Never accept a URL from the request body,
    // Host header or forwarded host headers.

    const basePath =
        baseUrl.pathname.replace(/\/+$/, '');

    baseUrl.pathname =
        `${basePath}/reset-password`;

    baseUrl.search = '';

    baseUrl.hash =
        new URLSearchParams({
            token,
        }).toString();

    return baseUrl.toString();
}

/**
 * Queue a password reset email using the existing
 * encrypted authentication outbox.
 *
 * Must run inside the transaction that persists
 * the corresponding password reset token hash.
 *
 * resetId is the public UUID of the reset record.
 * token is plaintext and must never be logged.
 */
export function queuePasswordResetEmail({
    actorType,
    accountId,
    firstName,
    recipient,
    resetId,
    token,
    ttlSeconds,
}, connection) {
    requireTransaction(connection);

    assertPasswordResetActorType(actorType);

    if (
        typeof resetId !== 'string' ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
            .test(resetId)
    ) {
        throw new TypeError(
            'Invalid password recovery reference.',
        );
    }

    if (!isPasswordResetToken(token)) {
        throw new TypeError(
            'Invalid password recovery token.',
        );
    }

    const policy =
        getPasswordResetPolicy(actorType);

    const lifetime =
        ttlSeconds ?? policy.ttlSeconds;

    if (
        !Number.isSafeInteger(lifetime) ||
        lifetime < policy.minimumTokenLifetimeSeconds ||
        lifetime > policy.ttlSeconds ||
        lifetime >
            AUTH_DELIVERY_POLICY.maximumLifetimeSeconds
    ) {
        throw new TypeError(
            'Invalid password recovery delivery lifetime.',
        );
    }

    const resetUrl = createPasswordResetUrl(
        actorType,
        token,
    );

    const message = renderPasswordResetMessage({
        actorType,
        firstName,
        resetUrl,
        ttlSeconds: lifetime,
    });

    return queueAuthEmail({
        actorType,
        accountId,
        recipient,
        message,

        // Bind the encrypted delivery payload
        // to the authoritative reset record.
        referenceId: resetId,

        ttlSeconds: lifetime,

        priority:
            AUTH_DELIVERY_POLICY.priorities.passwordReset,

        // Cancel older pending recovery emails
        // and remove their encrypted credentials.
        replacePending: true,
    }, connection);
}
