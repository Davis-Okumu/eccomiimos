import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    authorizeCommunicationsAdministrator,
} from './communications.authorization.js';

import {
    recordCommunicationsManagementAudit,
} from './communications.audit.js';

import {
    inspectTemplateContent,
    listNewsletterOutbox,
    inspectNewsletterOutbox,
    listDeliveryAttempts,
    listNewsletterDispatchAttempts,
} from './communications.extended-reporting.repository.js';

const EXTENDED_REPORTING_ENABLED = false;

const TRANSACTION_OPTIONS = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

export function createExtendedCommunicationsReportingService() {
    async function executeRead(
        resource,
        resourcePublicId,
        auth,
        auditContext,
        callback,
    ) {
        if (EXTENDED_REPORTING_ENABLED !== true) {
            throw new Error(
                'Extended communications reporting remains locked.',
            );
        }

        if (
            auth?.actorType !== 'admin' ||
            !auth.actorId ||
            !auth.sessionId ||
            auth.mustChangePassword !== false ||
            auth.mfaVerified !== true
        ) {
            throw new AuthorizationError();
        }

        return withTransaction(
            async connection => {
                const authority =
                    await authorizeCommunicationsAdministrator(
                        {
                            resource,
                            operation: 'read',
                            auth,
                            auditContext,
                        },
                        connection,
                    );

                if (authority?.authorized !== true) {
                    throw new AuthorizationError();
                }

                const result = await callback(connection);

                const audit =
                    await recordCommunicationsManagementAudit(
                        {
                            resource,
                            operation: 'read',
                            administratorId:
                                authority.administratorId,
                            resourcePublicId,
                            auditContext,
                        },
                        connection,
                    );

                if (audit?.recorded !== true) {
                    throw new Error(
                        'Extended reporting audit failed.',
                    );
                }

                return result;
            },
            TRANSACTION_OPTIONS,
        );
    }

    return Object.freeze({
        inspectTemplate(publicId, auth, auditContext) {
            return executeRead(
                'communication_templates',
                publicId,
                auth,
                auditContext,
                connection => inspectTemplateContent(
                    publicId,
                    connection,
                ),
            );
        },

        listOutbox(input, auth, auditContext) {
            return executeRead(
                'communication_messages',
                null,
                auth,
                auditContext,
                connection => listNewsletterOutbox(
                    input,
                    connection,
                ),
            );
        },

        inspectOutbox(publicId, auth, auditContext) {
            return executeRead(
                'communication_messages',
                publicId,
                auth,
                auditContext,
                connection => inspectNewsletterOutbox(
                    publicId,
                    connection,
                ),
            );
        },

        listMessageAttempts(input, auth, auditContext) {
            return executeRead(
                'communication_messages',
                input.publicId,
                auth,
                auditContext,
                connection => listDeliveryAttempts(
                    input,
                    connection,
                ),
            );
        },

        listNewsletterAttempts(input, auth, auditContext) {
            return executeRead(
                'communication_messages',
                input.publicId,
                auth,
                auditContext,
                connection => listNewsletterDispatchAttempts(
                    input,
                    connection,
                ),
            );
        },
    });
}
