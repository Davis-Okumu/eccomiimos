import {
    AuthenticationError,
} from '../../../errors/index.js';

import {
    revokeAllSessions,
} from '../auth.service.js';

export function revokeAllCustomerSessions({
    auth,
    currentPassword,
    code = null,
    requestId = null,
}) {
    if (auth?.actorType !== 'client') {
        throw new AuthenticationError();
    }

    return revokeAllSessions({
        auth,
        currentPassword,
        code,
        requestId,
    });
}