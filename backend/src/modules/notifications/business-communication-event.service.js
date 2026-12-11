import {
    requireNotificationTransaction,
} from './business-notification.policy.js';

import {
    findFreshBusinessCommunicationEvent,
} from './business-communication-event.repository.js';

/**
 * Internal inspection only.
 *
 * The event determines the account, resource, template
 * and permitted channels. The caller cannot choose a
 * recipient, purpose, template, message or destination.
 */
export function createDurableBusinessCommunicationService({
    preflight,
} = {}) {
    if (typeof preflight?.inspect !== 'function') {
        throw new TypeError(
            'Trusted communication preflight is required.',
        );
    }

    async function inspectEvent(publicId, connection) {
        requireNotificationTransaction(connection);

        const event =
            await findFreshBusinessCommunicationEvent(
                publicId,
                connection,
            );

        if (!event) {
            return Object.freeze({
                found: false,
                reason: 'EVENT_UNAVAILABLE_OR_EXPIRED',
                candidates: Object.freeze([]),
                deliveryAllowed: false,
                queueAllowed: false,
            });
        }

        const outcomes = [];

        for (const candidate of event.candidates) {
            const inspection = await preflight.inspect(
                {
                    templateCode: candidate.templateCode,
                    channel: candidate.channel,
                    clientId: event.clientId,
                    subjectPublicId: event.subjectPublicId,
                },
                connection,
            );

            if (
                !inspection ||
                inspection.deliveryAllowed !== false ||
                inspection.queueAllowed !== false
            ) {
                throw new Error(
                    'Unexpected external delivery authorization.',
                );
            }

            outcomes.push(
                Object.freeze({
                    templateCode: candidate.templateCode,
                    channel: candidate.channel,
                    stateVerified:
                        inspection.stateVerified === true,
                    eligibilityInspected:
                        inspection.eligibilityInspected === true,
                    recipientChecksPassed:
                        inspection.recipientChecksPassed === true,
                    durableEventVerified: true,
                    deliveryAllowed: false,
                    queueAllowed: false,
                    reason: inspection.reason,
                }),
            );
        }

        return Object.freeze({
            found: true,
            publicId: event.publicId,
            durableEventVerified: true,
            candidates: Object.freeze(outcomes),
            deliveryAllowed: false,
            queueAllowed: false,
        });
    }

    return Object.freeze({
        inspectEvent,
    });
}