import {
    assertAuditAction,
    assertAuditResourceType,
    normalizeAuditResourceId,
    assertAuditOutcome,
    assertAuditSeverity,
} from '../../modules/audit/audit.policy.js';

import {
    sanitizeAuditMetadata,
} from '../../modules/audit/audit.sanitizer.js';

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
    assertTemplateMutationOperation,
    assertTemplateMutationServiceEnabled,
} from './communications.template-mutation.policy.js';

import {
    assertTemplateMutationTransaction,
} from './communications.template-mutation.contract.js';

const RESOURCE = 'communication_templates';

const AUDIT_ACTIONS = Object.freeze({
    create: 'create',
    update: 'update',
    activate: 'update',
    deactivate: 'update',
});

export const TEMPLATE_MUTATION_AUDIT_CAPABILITIES =
    Object.freeze({
        trustedAuditContext: true,
        sameTransactionRequired: true,
        actorBindingRequired: true,
        publicResourceIdentifierRequired: true,
        credentialMaterialExcluded: true,
        templateContentExcluded: true,
        freeTextReasonExcluded: true,
        auditFailurePropagation: true,
        auditPolicyReconciled: true,
        centralAuditValidationRequired: true,
        exactMetadataPreservationRequired: true,
        affectedCountRecorded: true,
        successfulInsertionRequired: true,
        runtimeVerified: false,
    });

function buildCanonicalTemplateMutationAuditEvent({
    operation,
    resourceId,
    changed,
}) {
    assertTemplateMutationOperation(operation);

    if (
        !Object.hasOwn(AUDIT_ACTIONS, operation) ||
        typeof changed !== 'boolean'
    ) {
        throw new TypeError(
            'Invalid template mutation audit event.',
        );
    }

    const action = AUDIT_ACTIONS[operation];
    const resourceType = RESOURCE;
    const outcome = 'success';
    const severity = 'info';

    assertAuditAction(action);
    assertAuditResourceType(resourceType);
    assertAuditOutcome(outcome);
    assertAuditSeverity(severity);

    const publicId =
        assertCommunicationPublicId(resourceId);

    const normalizedResourceId =
        normalizeAuditResourceId(publicId);

    if (normalizedResourceId !== publicId) {
        throw new Error(
            'Template audit resource identity mismatch.',
        );
    }

    const expectedMetadata = Object.freeze({
        operationCode: operation.toUpperCase(),
        mfaVerified: true,
        affectedCount: changed ? 1 : 0,
    });

    const metadata =
        sanitizeAuditMetadata(expectedMetadata);

    if (
        !metadata ||
        typeof metadata !== 'object' ||
        Object.keys(metadata).length !==
            Object.keys(expectedMetadata).length ||
        metadata.operationCode !==
            expectedMetadata.operationCode ||
        metadata.mfaVerified !== true ||
        metadata.affectedCount !==
            expectedMetadata.affectedCount
    ) {
        throw new Error(
            'Template audit metadata was not preserved.',
        );
    }

    return Object.freeze({
        action,
        resourceType,
        resourceId: normalizedResourceId,
        outcome,
        severity,
        metadata: Object.freeze({
            ...metadata,
        }),
    });
}

export async function recordTemplateMutationAudit(
    {
        resource,
        operation,
        administratorId,
        resourcePublicId,
        changed,
        reason,
        auditContext,
        metadata,
    },
    connection,
) {
    assertTemplateMutationServiceEnabled();
    assertTemplateMutationTransaction(connection);
    assertTemplateMutationOperation(operation);

    if (
        resource !== RESOURCE ||
        !Object.hasOwn(AUDIT_ACTIONS, operation) ||
        typeof changed !== 'boolean' ||
        typeof reason !== 'string' ||
        reason.trim().length === 0
    ) {
        throw new TypeError(
            'Invalid template mutation audit input.',
        );
    }

    const context =
        assertAuditContext(auditContext);

    const actorId =
        normalizeCommunicationDatabaseId(
            administratorId,
        );

    if (
        context.source !== 'http' ||
        context.actorType !== 'admin' ||
        normalizeCommunicationDatabaseId(
            context.administratorId,
        ) !== actorId
    ) {
        throw new Error(
            'Template mutation audit actor mismatch.',
        );
    }

    const resourceId =
        assertCommunicationPublicId(
            resourcePublicId,
        );

    if (
        !metadata ||
        typeof metadata.active !== 'boolean'
    ) {
        throw new TypeError(
            'Invalid template mutation audit metadata.',
        );
    }

    if (
        operation === 'create' &&
        (changed !== true || metadata.active !== false)
    ) {
        throw new Error(
            'Invalid creation audit state.',
        );
    }

    if (
        operation === 'activate' &&
        metadata.active !== true
    ) {
        throw new Error(
            'Invalid activation audit state.',
        );
    }

    if (
        operation === 'deactivate' &&
        metadata.active !== false
    ) {
        throw new Error(
            'Invalid deactivation audit state.',
        );
    }

    if (
        TEMPLATE_MUTATION_AUDIT_CAPABILITIES
            .auditPolicyReconciled !== true
    ) {
        throw new Error(
            'Template mutation audit policy is not ready.',
        );
    }

    /**
     * Do not include arbitrary request metadata, template
     * bodies, subjects, passwords, MFA codes or free-text
     * reasons in the general audit event.
     *
     * The existing trusted audit API owns persistence.
     */
    const event =
        buildCanonicalTemplateMutationAuditEvent({
            operation,
            resourceId,
            changed,
        });

    const persistenceResult =
        await recordTrustedAuditEvent(
            context,
            event,
            connection,
        );

    if (
        !persistenceResult ||
        persistenceResult.affectedRows !== 1
    ) {
        throw new Error(
            'Template mutation audit insertion was not confirmed.',
        );
    }

    return Object.freeze({
        recorded: true,
        resourceId,
        operation,
        changed,
        deliveryAuthorized: false,
    });
}
