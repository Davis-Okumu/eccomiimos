import { randomUUID } from 'node:crypto';

import {
    queryOne,
    executeMutation,
} from '../../../database/index.js';

function requireTransaction(executor) {
    if (
        !executor ||
        typeof executor.execute !== 'function'
    ) {
        throw new TypeError(
            'Registration transaction executor required.',
        );
    }
}

export function findRegistrationAccount(
    email,
    executor,
) {
    /*
     * Archived, suspended and managed accounts are
     * included to prevent accidental account takeover.
     */
    return queryOne(
        `SELECT id
         FROM clients
         WHERE email = ?`,
        [email],
        executor,
    );
}

export async function insertRegisteredAccount(
    account,
    passwordHash,
    executor,
) {
    requireTransaction(executor);

    const publicId = randomUUID();

    const result = await executeMutation(
        `INSERT INTO clients (
            public_id,
            first_name,
            last_name,
            email,
            password_hash,
            phone,
            client_type,
            company_name,
            status,
            registration_source,
            email_verified_at,
            password_changed_at,
            terms_accepted_at,
            terms_version,
            privacy_accepted_at,
            privacy_version
        ) VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?,
            'active',
            'website',
            NULL,
            UTC_TIMESTAMP(6),
            UTC_TIMESTAMP(6),
            ?,
            UTC_TIMESTAMP(6),
            ?
        )`,
        [
            publicId,
            account.firstName,
            account.lastName,
            account.email,
            passwordHash,
            account.phone,
            account.clientType,
            account.companyName,
            account.termsVersion,
            account.privacyVersion,
        ],
        executor,
    );

    if (result.affectedRows !== 1) {
        throw new Error(
            'Registration insertion failed.',
        );
    }

    const created = await queryOne(
        `SELECT
            id,
            public_id AS publicId
         FROM clients
         WHERE public_id = ?`,
        [publicId],
        executor,
    );

    if (
        !created ||
        created.publicId !== publicId
    ) {
        throw new Error(
            'Registered account could not be confirmed.',
        );
    }

    /*
     * "active" permits the restricted sign-in flow.
     * Existing mandatory email-verification middleware
     * prevents access to protected business resources.
     */
    return created;
}

export async function insertRegistrationPreferences(
    accountId,
    executor,
) {
    requireTransaction(executor);

    const result = await executeMutation(
        `INSERT INTO client_preferences (
            client_id,
            email_notifications,
            sms_notifications,
            marketing_email,
            marketing_sms,
            property_alerts,
            project_alerts,
            marketing_email_consent_at,
            marketing_sms_consent_at
        ) VALUES (
            ?, 1, 0, 0, 0, 0, 1, NULL, NULL
        )`,
        [accountId],
        executor,
    );

    if (result.affectedRows !== 1) {
        throw new Error(
            'Customer preference insertion failed.',
        );
    }
}