import { config } from '../../config/env.js';

import {
    inspectBusinessCommunicationConfig,
} from './business-communication.config.js';

import {
    resolveBusinessCommunicationCandidates,
} from './business-communication.mapping.js';

export function getBusinessCommunicationReadiness() {
    return inspectBusinessCommunicationConfig(config);
}

/**
 * Internal planning only. No database mutation or network
 * operation is performed by this function.
 */
export function planBusinessCommunication(eventName) {
    const readiness = getBusinessCommunicationReadiness();

    return Object.freeze(
        resolveBusinessCommunicationCandidates(eventName)
            .map(candidate => Object.freeze({
                ...candidate,
                channelReadiness: readiness[candidate.channel],
                queueAllowed: false,
                deliveryAuthorized: false,
            })),
    );
}