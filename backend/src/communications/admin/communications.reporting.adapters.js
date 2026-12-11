import {
    authorizeCommunicationsAdministrator,
} from './communications.authorization.js';

import {
    recordCommunicationsManagementAudit,
} from './communications.audit.js';

import {
    normalizeCommunicationDatabaseId,
} from '../communications.policy.js';

import {
    assertAuditContext,
} from '../../modules/audit/audit.context.js';

const OPERATION_RESOURCES = Object.freeze({
    template_list: 'communication_templates',
    template_inspect: 'communication_templates',
    message_list: 'communication_messages',
    message_inspect: 'communication_messages',
    statistics: 'communication_messages',
});

function resolveResource(operation) {
    if (
        typeof operation !== 'string' ||
        !Object.hasOwn(OPERATION_RESOURCES, operation)
    ) {
        throw new TypeError(
            'Unsupported communications reporting operation.',
        );
    }

    return OPERATION_RESOURCES[operation];
}

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.commit !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'Reporting transaction required.',
        );
    }
}

export function createCommunicationsReportingAdapters() {
    const authorizedTransactions = new WeakMap();

    async function authorizeReporting(
        { operation, auth, auditContext },
        connection,
    ) {
        requireTransaction(connection);

        const resource = resolveResource(operation);
        const context = assertAuditContext(auditContext);

        authorizedTransactions.delete(connection);

        const authority =
            await authorizeCommunicationsAdministrator(
                {
                    resource,
                    operation: 'read',
                    auth,
                    auditContext: context,
                },
                connection,
            );

        if (
            authority?.authorized !== true ||
            authority.resource !== resource ||
            authority.operation !== 'read'
        ) {
            throw new Error(
                'Reporting authorization was not established.',
            );
        }

        const administratorId =
            normalizeCommunicationDatabaseId(
                authority.administratorId,
            );

        authorizedTransactions.set(
            connection,
            Object.freeze({
                operation,
                resource,
                administratorId,
                auditContext: context,
            }),
        );

        return Object.freeze({
            authorized: true,
            administratorId,
            deliveryAuthorized: false,
        });
    }

    async function recordReportingAudit(
        {
            operation,
            auth,
            auditContext,
            resourcePublicId = null,
        },
        connection,
    ) {
        requireTransaction(connection);

        const authority =
            authorizedTransactions.get(connection);

        authorizedTransactions.delete(connection);

        const context = assertAuditContext(auditContext);

        if (
            !authority ||
            authority.operation !== operation ||
            authority.resource !== resolveResource(operation) ||
            authority.auditContext !== context ||
            authority.administratorId !==
                normalizeCommunicationDatabaseId(
                    auth?.actorId,
                )
        ) {
            throw new Error(
                'Reporting audit authorization mismatch.',
            );
        }

        const audit =
            await recordCommunicationsManagementAudit(
                {
                    resource: authority.resource,
                    operation: 'read',
                    administratorId:
                        authority.administratorId,
                    resourcePublicId,
                    auditContext: context,
                },
                connection,
            );

        if (audit?.recorded !== true) {
            throw new Error(
                'Reporting audit recording failed.',
            );
        }

        return Object.freeze({
            recorded: true,
            deliveryAuthorized: false,
        });
    }

    return Object.freeze({
        authorizeReporting,
        recordReportingAudit,
    });
}
