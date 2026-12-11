import {
    AuthenticationError,
} from '../../../errors/index.js';

import {
    changeAccountPassword,
} from '../password.service.js';

export function changeCustomerPassword({
    auth,
    currentPassword,
    newPassword,
    code = null,
    requestId = null,
}) {
    if (auth?.actorType !== 'client') {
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
