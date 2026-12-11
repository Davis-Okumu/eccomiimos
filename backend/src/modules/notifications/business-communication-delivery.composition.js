import {
    createBusinessCommunicationPreflight,
    getBusinessCommunicationPreflightCapabilities,
} from './business-communication-preflight.service.js';

/**
 * Internal application composition.
 *
 * The fingerprint secret must originate from the canonical
 * persistent communication fingerprint configuration.
 *
 * Do not use an arbitrary request value, merchant key,
 * provider credential or newly generated per-request secret.
 *
 * Importing this module starts no jobs and opens no connection.
 */
export async function createTrustedBusinessDeliveryPreflight({
    secret,
} = {}) {
    if (secret == null) {
        throw new TypeError(
            'Trusted communication fingerprint key required.',
        );
    }

    const [
        { createProtectedMessageEligibilityService },
        { resolveTrustedCommunicationPurpose },
        { resolveTrustedPreferenceMapping },
    ] = await Promise.all([
        import(
            '../../communications/messages/message.eligibility.js'
        ),
        import(
            '../../communications/purposes/purpose.registry.js'
        ),
        import(
            '../../communications/preferences/preference.mapping.js'
        ),
    ]);

    const canonicalEligibility =
        createProtectedMessageEligibilityService({
            secret,
        });

    const application = createBusinessCommunicationPreflight({
        async inspectEligibility(input, connection) {
            const purpose =
                resolveTrustedCommunicationPurpose({
                    templateCode: input.templateCode,
                    channel: input.channel,
                });

            if (
                purpose.purpose !== 'transactional' ||
                purpose.recipientType !== 'client'
            ) {
                throw new Error(
                    'Unauthorized business communication purpose.',
                );
            }

            const mapping = resolveTrustedPreferenceMapping({
                templateCode: input.templateCode,
                channel: input.channel,
            });

            if (
                mapping.mapped !== true ||
                mapping.purpose !== 'transactional' ||
                mapping.recipientType !== 'client'
            ) {
                throw new Error(
                    'Missing canonical preference mapping.',
                );
            }

            return canonicalEligibility
                .inspectProtectedMessageEligibility(
                    input,
                    connection,
                );
        },
    });

    return Object.freeze({
        preflight: application,
        capabilities:
            getBusinessCommunicationPreflightCapabilities(),
        ready: false,
        deliveryAuthorized: false,
    });
}