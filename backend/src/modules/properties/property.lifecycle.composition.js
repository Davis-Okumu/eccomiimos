import {
    createPropertyLifecycleAdminService,
} from './property.lifecycle.service.js';

import {
    assertAdditionalPublicationReadiness,
} from './property.readiness.service.js';

/*
 * Trusted server-side composition only.
 *
 * The supplied audit adapter must persist the audit
 * event using the originating database transaction.
 */
export function createComposedPropertyLifecycleService({
    authorizeAdministrator,
    recordLifecycleAudit,
} = {}) {
    if (
        typeof authorizeAdministrator !== 'function' ||
        typeof recordLifecycleAudit !== 'function'
    ) {
        throw new TypeError(
            'Trusted authorization and audit dependencies required.',
        );
    }

    async function persistRequiredAudit(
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

        if (
            !event ||
            !['publish', 'unpublish'].includes(event.action)
        ) {
            throw new TypeError(
                'Unsupported property lifecycle audit action.',
            );
        }

        const actor = await authorizeAdministrator(
            event.authorizationContext,
            'properties.publish',
            { requiredScope: 'all' },
        );

        if (
            !actor?.auditContext ||
            String(actor.administratorId) !==
                String(event.administratorId)
        ) {
            throw new Error(
                'Property audit authorization mismatch.',
            );
        }

        const result = await recordLifecycleAudit(
            Object.freeze({
                action: event.action,
                auditContext: actor.auditContext,
                administratorId: event.administratorId,
                propertyId: event.propertyId,
                reason: event.reason,
                previousStatus: event.previousStatus,
                nextStatus: event.nextStatus,
                previousVisibility: event.previousVisibility,
                nextVisibility: event.nextVisibility,
                rowVersion: event.rowVersion,
            }),
            connection,
        );

        if (
            !result ||
            result.affectedRows !== 1
        ) {
            throw new Error(
                'Property lifecycle audit insertion was not confirmed.',
            );
        }

        return result;
    }

    return createPropertyLifecycleAdminService({
        authorizeAdministrator,
        assertAdditionalPublicationReadiness,
        recordLifecycleAudit: persistRequiredAudit,
    });
}
