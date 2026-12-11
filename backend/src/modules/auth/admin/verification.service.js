import {
    AuthenticationError,
} from '../../../errors/index.js';

import {
    requestEmailVerification,
    resendEmailVerification,
    confirmEmailVerification,
} from '../verification.service.js';

function requireAdministratorContext(auth) {
    if (
        !auth ||
        auth.actorType !== 'admin'
    ) {
        throw new AuthenticationError();
    }
}

export function requestAdministratorEmailVerification(
    input,
) {
    requireAdministratorContext(input?.auth);

    return requestEmailVerification(input);
}

export function resendAdministratorEmailVerification(
    input,
) {
    requireAdministratorContext(input?.auth);

    return resendEmailVerification(input);
}

export function confirmAdministratorEmailVerification(
    input,
) {
    requireAdministratorContext(input?.auth);

    return confirmEmailVerification(input);
}
