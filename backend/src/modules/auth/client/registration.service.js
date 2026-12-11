import {
    config,
} from '../../../config/env.js';

import {
    withTransaction,
} from '../../../database/index.js';

import {
    ConflictError,
    ServiceUnavailableError,
} from '../../../errors/index.js';

import {
    createPasswordHash,
} from '../password.service.js';

import {
    recordPasswordHistory,
} from '../auth.repository.js';

import {
    recordAuditEvent,
} from '../../audit/audit.service.js';

import {
    createRegistrationPolicy,
} from './registration.policy.js';

import {
    createRegistrationService,
} from './registration.core.js';

import {
    findRegistrationAccount,
    insertRegisteredAccount,
    insertRegistrationPreferences,
} from './registration.repository.js';

/*
 * Read the deployment settings only after the
 * existing environment loader has initialized.
 *
 * The registration feature is fail-closed by default.
 */

const configuration = createRegistrationPolicy(
    process.env,
    {
        emailVerificationRequired:
            config.auth.client
                .emailVerificationRequired,

        emailDeliveryConfigured:
            config.email.enabled === true,

        minimumPasswordLength:
            config.password.minLength,

        maximumPasswordLength:
            config.password.maxLength,
    },
);

export function getRegistrationPolicy() {
    return configuration;
}

const register = createRegistrationService({
    transaction: withTransaction,

    hashPassword: createPasswordHash,

    findByEmail: findRegistrationAccount,

    insertAccount: insertRegisteredAccount,

    insertPreferences:
        insertRegistrationPreferences,

    async recordPasswordHistory(
        accountId,
        passwordHash,
        connection,
    ) {
        const result = await recordPasswordHistory(
            'client',
            accountId,
            passwordHash,
            connection,
        );

        if (result?.affectedRows !== 1) {
            throw new Error(
                'Initial password history was not recorded.',
            );
        }
    },

    async recordRegistrationAudit(
        {
            publicId,
            requestId,
            ipAddress,
        },
        connection,
    ) {
        await recordAuditEvent(
            {
                auth: {
                    actorType: 'anonymous',
                },

                action: 'create',
                resourceType: 'clients',
                resourceId: publicId,

                outcome: 'success',
                severity: 'info',

                requestId,
                ipAddress,
            },
            connection,
        );
    },

    isConflict(error) {
        return error instanceof ConflictError;
    },

    unavailableError() {
        return new ServiceUnavailableError(
            'Customer registration is currently unavailable.',
        );
    },

    legalVersionError() {
        return new ConflictError(
            'The legal documents have changed. Review the current versions.',
        );
    },
});

export function registerCustomerAccount({
    input,
    requestId,
    ipAddress,
}) {
    return register({
        input,
        policy: configuration,
        requestId,
        ipAddress,
    });
}