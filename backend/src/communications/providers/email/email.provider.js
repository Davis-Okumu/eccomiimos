import {
    COMMUNICATION_CHANNEL,
} from '../../communications.constants.js';

import {
    createCommunicationProvider,
} from '../provider.contract.js';

export function createEmailProvider({
    name,
    transport,
    supportsIdempotency = false,
    supportsWebhooks = false,
}) {
    return createCommunicationProvider({
        name,
        channel: COMMUNICATION_CHANNEL.EMAIL,
        transport,
        supportsIdempotency,
        supportsWebhooks,
    });
}
