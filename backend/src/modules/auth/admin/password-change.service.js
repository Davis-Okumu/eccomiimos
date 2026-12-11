import {
    AuthenticationError,
} from '../../../errors/index.js';

import {
    changeAccountPassword,
} from '../password.service.js';

export function changeAdministratorPassword({
    auth,
    currentPassword,
    newPassword,
    code = null,
    requestId = null,
}) {
    if (auth?.actorType !== 'admin') {
        throw new AuthenticationError();
    }

    return changeAccountPassword({
        auth,
        currentPassword,
        newPassword,
        code,
        requestId,
    });
}
