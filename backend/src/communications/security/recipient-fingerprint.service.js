import {
    createHmac,
    hkdfSync,
} from 'node:crypto';

import {
    assertCommunicationChannel,
    normalizeCommunicationRecipient,
} from '../communications.policy.js';

import {
    RECIPIENT_FINGERPRINT_VERSION,
} from '../consent/consent.constants.js';

export function createRecipientFingerprintService({ secret }) {
    if (
        typeof secret !== 'string' ||
        !/^[a-fA-F0-9]{128}$/.test(secret)
    ) {
        throw new TypeError('Invalid fingerprint root secret.');
    }

    const rootKey = Buffer.from(secret, 'hex');

    let fingerprintKey;

    try {
        fingerprintKey = Buffer.from(
            hkdfSync(
                'sha256',
                rootKey,
                Buffer.from(
                    'eccomiimos:communications:fingerprint:salt:v1',
                    'utf8',
                ),
                Buffer.from(
                    'eccomiimos:communications:recipient:hmac:v1',
                    'utf8',
                ),
                32,
            ),
        );
    } finally {
        rootKey.fill(0);
    }

    function fingerprint({ channel, recipient }) {
        const normalizedChannel =
            assertCommunicationChannel(channel);

        const normalizedRecipient =
            normalizeCommunicationRecipient(
                normalizedChannel,
                recipient,
            );

        const digest = createHmac(
            'sha256',
            fingerprintKey,
        )
            .update(
                JSON.stringify([
                    RECIPIENT_FINGERPRINT_VERSION,
                    normalizedChannel,
                    normalizedRecipient,
                ]),
                'utf8',
            )
            .digest('hex');

        return Object.freeze({
            channel: normalizedChannel,
            fingerprint: digest,
            fingerprintVersion: RECIPIENT_FINGERPRINT_VERSION,
        });
    }

    return Object.freeze({
        fingerprint,
    });
}
