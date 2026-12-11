import {
    assertAuditContext,
} from '../../modules/audit/audit.context.js';

import {
    recordTrustedAuditEvent,
} from '../../modules/audit/audit.service.js';

import {
    normalizeCommunicationDatabaseId,
    assertCommunicationPublicId,
} from '../communications.policy.js';

import {
    requireNewsletterTransaction,
} from '../newsletter/newsletter.policy.js';

const ACTIONS = Object.freeze({
    read: 'read',
    create: 'create',
    update: 'update',
    schedule: 'update',
    cancel: 'update',
});

export async function recordCommunicationsManagementAudit(
    {
        resource,
        operation,
        administratorId,
        resourcePublicId = null,
        auditContext,
    },
    connection,
) {
    requireNewsletterTransaction(connection);

    if (
        ![
            'newsletter',
            'campaigns',
            'communication_templates',
            'communication_messages',
        ].includes(resource) ||
        !Object.hasOwn(ACTIONS, operation) ||
        (resource !== 'campaigns' && operation !== 'read')
    ) {
        throw new TypeError(
            'Invalid communications audit operation.',
        );
    }

    const context = assertAuditContext(auditContext);

    if (
        context.source !== 'http' ||
        context.actorType !== 'admin' ||
        normalizeCommunicationDatabaseId(
            context.administratorId,
        ) !== normalizeCommunicationDatabaseId(
            administratorId,
        )
    ) {
        throw new Error(
            'Communications audit actor mismatch.',
        );
    }

    const resourceId = resourcePublicId === null
        ? null
        : assertCommunicationPublicId(resourcePublicId);

    await recordTrustedAuditEvent(
        context,
        {
            action: ACTIONS[operation],
            resourceType: resource,
            resourceId,
            outcome: 'success',
            severity: 'info',
            metadata: {
                operationCode: operation.toUpperCase(),
                mfaVerified: true,
            },
        },
        connection,
    );

    return Object.freeze({
        recorded: true,
        deliveryAuthorized: false,
    });
}
