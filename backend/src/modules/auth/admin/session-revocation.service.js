import {
    AuthenticationError,
} from '../../../errors/index.js';

import {
    revokeAllSessions,
} from '../auth.service.js';

export function revokeAllAdministratorSessions({
    auth,
    currentPassword,
    code = null,
    requestId = null,
}) {
    if (auth?.actorType !== 'admin') {
        throw new AuthenticationError();
    }

    return revokeAllSessions({
        auth,
        currentPassword,
        code,
        requestId,
    });
}