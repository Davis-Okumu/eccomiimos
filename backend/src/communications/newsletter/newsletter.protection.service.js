import {
    randomBytes,
    createCipheriv,
    createDecipheriv,
    createHmac,
} from 'node:crypto';

import {
    assertCommunicationPublicId,
} from '../communications.policy.js';

import {
    normalizeNewsletterEmail,
} from './newsletter.policy.js';

const PURPOSES = Object.freeze([
    'confirmation',
    'unsubscribe',
    'campaign',
]);

const MAX_PAYLOAD_BYTES = 131072;

export function createNewsletterProtectionService({
    encryptionKey,
}) {
    if (
        !Buffer.isBuffer(encryptionKey) ||
        encryptionKey.length !== 32
    ) {
        throw new TypeError(
            'A 32-byte newsletter encryption root key is required.',
        );
    }

    const key = createHmac('sha256', encryptionKey)
        .update('eccomiimos:newsletter:encryption:v1')
        .digest();

    function context(input) {
        const publicId =
            assertCommunicationPublicId(input.publicId);

        const subscriberPublicId =
            assertCommunicationPublicId(
                input.subscriberPublicId,
            );

        if (!PURPOSES.includes(input.purpose)) {
            throw new TypeError(
                'Invalid newsletter protection purpose.',
            );
        }

        return Buffer.from(JSON.stringify([
            'eccomiimos:newsletter:protected-envelope:v1',
            publicId,
            subscriberPublicId,
            input.purpose,
        ]), 'utf8');
    }

    function seal(binding, payload) {
        const aad = context(binding);

        const plaintext = Buffer.from(
            JSON.stringify(payload),
            'utf8',
        );

        try {
            if (
                plaintext.length === 0 ||
                plaintext.length > MAX_PAYLOAD_BYTES
            ) {
                throw new TypeError(
                    'Invalid newsletter payload size.',
                );
            }

            const iv = randomBytes(12);

            const cipher = createCipheriv(
                'aes-256-gcm',
                key,
                iv,
            );

            cipher.setAAD(aad);

            const ciphertext = Buffer.concat([
                cipher.update(plaintext),
                cipher.final(),
            ]);

            return JSON.stringify({
                version: 1,
                iv: iv.toString('base64url'),
                tag: cipher.getAuthTag().toString('base64url'),
                ciphertext: ciphertext.toString('base64url'),
            });
        } finally {
            plaintext.fill(0);
        }
    }

    function open(binding, protectedPayload) {
        if (
            typeof protectedPayload !== 'string' ||
            protectedPayload.length > 200000
        ) {
            throw new TypeError(
                'Invalid protected newsletter payload.',
            );
        }

        const envelope = JSON.parse(protectedPayload);

        if (envelope.version !== 1) {
            throw new Error(
                'Unsupported newsletter envelope version.',
            );
        }

        const iv = Buffer.from(envelope.iv, 'base64url');
        const tag = Buffer.from(envelope.tag, 'base64url');
        const ciphertext = Buffer.from(
            envelope.ciphertext,
            'base64url',
        );

        if (
            iv.length !== 12 ||
            tag.length !== 16 ||
            ciphertext.length > MAX_PAYLOAD_BYTES
        ) {
            throw new Error(
                'Invalid newsletter envelope.',
            );
        }

        const decipher = createDecipheriv(
            'aes-256-gcm',
            key,
            iv,
        );

        decipher.setAAD(context(binding));
        decipher.setAuthTag(tag);

        const chunks = [];

        try {
            chunks.push(decipher.update(ciphertext));
            chunks.push(decipher.final());

            const plaintext = Buffer.concat(chunks);

            try {
                const payload = JSON.parse(
                    plaintext.toString('utf8'),
                );

                if (payload.recipient !== undefined) {
                    normalizeNewsletterEmail(
                        payload.recipient,
                    );
                }

                return payload;
            } finally {
                plaintext.fill(0);
            }
        } finally {
            for (const chunk of chunks) {
                chunk.fill(0);
            }
        }
    }

    return Object.freeze({
        seal,
        open,
    });
}
