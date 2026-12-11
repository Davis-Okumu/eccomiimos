import {
    AuthenticationError,
} from '../../../errors/index.js';

import {
    requestEmailVerification,
    resendEmailVerification,
    confirmEmailVerification,
} from '../verification.service.js';

function requireCustomerContext(auth) {
    if (
        !auth ||
        auth.actorType !== 'client'
    ) {
        throw new AuthenticationError();
    }
}

export function requestCustomerEmailVerification(
    input,
) {
    requireCustomerContext(input?.auth);

    return requestEmailVerification(input);
}

export function resendCustomerEmailVerification(
    input,
) {
    requireCustomerContext(input?.auth);

    return resendEmailVerification(input);
}

export function confirmCustomerEmailVerification(
    input,
) {
    requireCustomerContext(input?.auth);

    return confirmEmailVerification(input);
}
