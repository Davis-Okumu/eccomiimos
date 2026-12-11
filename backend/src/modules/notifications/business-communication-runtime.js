import {
    createTrustedBusinessDeliveryPreflight,
} from './business-communication-delivery.composition.js';

import {
    createDurableBusinessCommunicationService,
} from './business-communication-event.service.js';

/**
 * Internal runtime composition.
 *
 * The stable fingerprint secret must be supplied by the
 * canonical trusted communication security composition.
 *
 * Construction performs no email/SMS delivery and starts
 * no scheduler. It remains an inspection-only runtime.
 */
export async function createBusinessCommunicationRuntime({
    secret,
} = {}) {
    const application =
        await createTrustedBusinessDeliveryPreflight({
            secret,
        });

    const events =
        createDurableBusinessCommunicationService({
            preflight: application.preflight,
        });

    return Object.freeze({
        inspectEvent: events.inspectEvent,
        durablePublicationPrepared: true,
        domainStateInspectionPrepared: true,
        domainDeliveryAuthorized: false,
        draftCreationAuthorized: false,
        queueAllowed: false,
        providerDeliveryAllowed: false,
        schedulerStarted: false,
    });
}

export function getBusinessCommunicationCapabilities() {
    return Object.freeze({
        durableBusinessEvents: true,
        deterministicEventIdentity: true,
        duplicatePublicationProtection: true,
        expiredEventDeliveryExclusion: true,
        independentInAppPreferences: true,
        canonicalEligibilityComposition: true,
        sandboxFinancialEventsExcluded: true,
        immediateProviderRequests: false,
        protectedDraftMaterialization: false,
        queueMutationAuthorized: false,
        backgroundProcessingAuthorized: false,
        liveDeliveryAuthorized: false,
    });
}