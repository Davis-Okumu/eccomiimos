import {
    assertAuditContext,
} from '../audit/audit.context.js';

import {
    assertAuditDatabaseId,
    assertAuditAction,
    assertAuditResourceType,
    normalizeAuditResourceId,
} from '../audit/audit.policy.js';

import {
    sanitizeAuditMetadata,
} from '../audit/audit.sanitizer.js';

import {
    recordTrustedAuditEvent,
} from '../audit/audit.service.js';

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function assertLifecycleTransition(event) {
    if (event.action === 'publish') {
        if (
            !['draft', 'available'].includes(
                event.previousStatus,
            ) ||
            event.nextStatus !== 'available' ||
            event.previousVisibility !== 'private' ||
            event.nextVisibility !== 'public'
        ) {
            throw new TypeError(
                'Invalid publication audit transition.',
            );
        }

        return;
    }

    if (event.action === 'unpublish') {
        if (
            event.previousStatus !== 'available' ||
            event.nextStatus !== 'available' ||
            event.previousVisibility !== 'public' ||
            event.nextVisibility !== 'private'
        ) {
            throw new TypeError(
                'Invalid unpublication audit transition.',
            );
        }

        return;
    }

    throw new TypeError(
        'Unsupported property audit operation.',
    );
}

export async function recordPropertyLifecycleAudit(
    event,
    connection,
) {
    if (
        !connection ||
        typeof connection.execute !== 'function'
    ) {
        throw new TypeError(
            'Originating transaction required.',
        );
    }

    if (!event || typeof event !== 'object') {
        throw new TypeError(
            'Property lifecycle audit event required.',
        );
    }

    const context = assertAuditContext(
        event.auditContext,
    );

    if (
        context.source !== 'http' ||
        context.actorType !== 'admin' ||
        assertAuditDatabaseId(
            context.administratorId,
        ) !== assertAuditDatabaseId(
            event.administratorId,
        )
    ) {
        throw new Error(
            'Property lifecycle audit actor mismatch.',
        );
    }

    assertLifecycleTransition(event);

    if (
        typeof event.propertyId !== 'string' ||
        !UUID_PATTERN.test(event.propertyId)
    ) {
        throw new TypeError(
            'Invalid property audit resource identity.',
        );
    }

    const action = assertAuditAction(event.action);

    const resourceType =
        assertAuditResourceType('properties');

    const resourceId =
        normalizeAuditResourceId(event.propertyId);

    const expectedMetadata = Object.freeze({
        operationCode: action.toUpperCase(),
        mfaVerified: true,
        affectedCount: 1,
    });

    const metadata = sanitizeAuditMetadata(
        expectedMetadata,
    );

    if (
        !metadata ||
        Object.keys(metadata).length !== 3 ||
        metadata.operationCode !==
            expectedMetadata.operationCode ||
        metadata.mfaVerified !== true ||
        metadata.affectedCount !== 1
    ) {
        throw new Error(
            'Property audit metadata was not preserved.',
        );
    }

    /*
     * Free-text reasons, credentials and arbitrary
     * request data must not enter the general audit log.
     */

    const result = await recordTrustedAuditEvent(
        context,
        {
            action,
            resourceType,
            resourceId,
            outcome: 'success',
            severity: 'info',
            metadata,
        },
        connection,
    );

    if (!result || result.affectedRows !== 1) {
        throw new Error(
            'Property audit persistence was not confirmed.',
        );
    }

    return result;
}
