import {
    REGISTRATION_RESPONSE,
    hasCurrentLegalAcceptance,
    normalizeRegistrationRecord,
} from './registration.policy.js';

export function createRegistrationService({
    transaction,
    hashPassword,
    findByEmail,
    insertAccount,
    insertPreferences,
    recordPasswordHistory,
    recordRegistrationAudit,
    isConflict,
    unavailableError,
    legalVersionError,
}) {
    for (
        const dependency of [
            transaction,
            hashPassword,
            findByEmail,
            insertAccount,
            insertPreferences,
            recordPasswordHistory,
            recordRegistrationAudit,
            isConflict,
            unavailableError,
            legalVersionError,
        ]
    ) {
        if (typeof dependency !== 'function') {
            throw new TypeError(
                'Registration dependencies are incomplete.',
            );
        }
    }

    return async function register({
        input,
        policy,
        requestId = null,
        ipAddress = null,
    }) {
        if (policy.enabled !== true) {
            throw unavailableError();
        }

        if (!hasCurrentLegalAcceptance(input, policy)) {
            throw legalVersionError();
        }

        const account =
            normalizeRegistrationRecord(
                input,
                policy,
            );

        /*
         * Perform the normal password-policy and hashing
         * work for both new and existing email addresses.
         *
         * Existing credentials are never modified.
         */
        const passwordHash =
            await hashPassword(input.password);

        let insertionConflict = false;

        try {
            await transaction(async connection => {
                const existing = await findByEmail(
                    account.email,
                    connection,
                );

                if (existing) {
                    return;
                }

                let created;

                try {
                    created = await insertAccount(
                        account,
                        passwordHash,
                        connection,
                    );
                } catch (error) {
                    insertionConflict =
                        isConflict(error) === true;

                    throw error;
                }

                if (
                    !created?.id ||
                    !created?.publicId
                ) {
                    throw new Error(
                        'Customer account insertion was not confirmed.',
                    );
                }

                await insertPreferences(
                    created.id,
                    connection,
                );

                await recordPasswordHistory(
                    created.id,
                    passwordHash,
                    connection,
                );

                await recordRegistrationAudit(
                    {
                        publicId: created.publicId,
                        requestId,
                        ipAddress,
                    },
                    connection,
                );
            });
        } catch (error) {
            /*
             * The unique email index remains the final
             * concurrency safeguard.
             *
             * Only a confirmed conflict involving an
             * existing email is treated as idempotent.
             */
            if (insertionConflict) {
                const existing = await findByEmail(
                    account.email,
                );

                if (existing) {
                    return REGISTRATION_RESPONSE;
                }
            }

            throw error;
        }

        return REGISTRATION_RESPONSE;
    };
}