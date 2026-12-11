import {
    COMMUNICATION_CHANNEL,
} from '../../communications.constants.js';

import {
    createCommunicationProvider,
} from '../provider.contract.js';

export function createInAppProvider({
    name = 'internal',
    transport,
    supportsIdempotency = false,
}) {
    return createCommunicationProvider({
        name,
        channel: COMMUNICATION_CHANNEL.IN_APP,
        transport,
        supportsIdempotency,
        supportsWebhooks: false,
    });
}
