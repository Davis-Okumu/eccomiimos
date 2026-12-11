import {
    assertTrustedMessageClassification,
} from '../purposes/purpose.policy.js';

import {
    resolveTrustedPreferenceMapping,
} from '../preferences/preference.mapping.js';

import {
    verifyAccountCommunicationRecipient,
    resolveAccountCommunicationPreference,
} from '../preferences/preference.service.js';

import {
    requireMessageTransaction,
} from './message.policy.js';

import {
    createCommunicationEligibilityService,
} from '../eligibility/eligibility.service.js';

import {
    AuthorizationError,
} from '../../errors/index.js';

/**
 * Verifies a draft recipient against the current account record.
 *
 * Account row locking serializes this check with compatible
 * account update operations.
 *
 * Draft eligibility does not authorize external delivery.
 */
export async function assertProtectedDraftRecipient(
    input,
    connection,
) {
    requireMessageTransaction(connection);

    const classification =
        assertTrustedMessageClassification(input);

    const verified =
        await verifyAccountCommunicationRecipient(
            {
                owner: classification.owner,
                channel: classification.channel,
                purpose: classification.purpose,
                recipient: input.recipient,
            },
            connection,
            {
                lock: true,
            },
        );

    if (!verified) {
        throw new AuthorizationError();
    }

    return classification;
}

/**
 * Read-only preference inspection for registered templates.
 *
 * Unknown mappings remain disabled. No notification preference
 * is interpreted as marketing or newsletter consent.
 */
export async function inspectProtectedMessagePreference(
    input,
    connection,
) {
    const classification =
        await assertProtectedDraftRecipient(
            input,
            connection,
        );

    const mapping = resolveTrustedPreferenceMapping({
        templateCode: classification.templateCode,
        channel: classification.channel,
    });

    if (!mapping.mapped) {
        return Object.freeze({
            enabled: false,
            reason: 'preference_mapping_unavailable',
            purpose: classification.purpose,
        });
    }

    const preference =
        await resolveAccountCommunicationPreference(
            {
                owner: classification.owner,
                channel: classification.channel,
                purpose: classification.purpose,
                notificationType: mapping.notificationType,
            },
            connection,
        );

    return Object.freeze({
        enabled: preference.enabled === true,
        reason:
            preference.enabled === true
                ? 'preference_enabled'
                : 'preference_disabled',
        purpose: classification.purpose,
    });
}

/**
 * Create a protected-message eligibility inspector.
 *
 * The fingerprint secret must come from trusted server
 * configuration. This factory must not be exposed directly
 * to HTTP request payloads.
 */
export function createProtectedMessageEligibilityService({
    secret,
}) {
    const eligibility =
        createCommunicationEligibilityService({
            secret,
        });

    async function inspectProtectedMessageEligibility(
        input,
        connection,
    ) {
        requireMessageTransaction(connection);

        return eligibility.inspectTrustedMessageEligibility(
            input,
            connection,
        );
    }

    return Object.freeze({
        inspectProtectedMessageEligibility,
    });
}

export function assertProtectedMessageDeliveryAuthorized() {
    throw new AuthorizationError();
}

export function getProtectedMessageEligibilityCapabilities() {
    return Object.freeze({
        trustedTemplateClassification: true,
        verifiedAccountRecipient: true,
        accountRowLockRequested: true,
        mappedPreferenceInspection: true,
        centralEligibilityInspector: true,
        callerOwnedTransactionSupported: true,
        persistentFingerprintInspection: true,
        domainAuthorizationReady: false,
        consentMutationReady: false,
        suppressionMutationReady: false,
        deliveryAuthorizationReady: false,
        deliveryEnabled: false,
    });
}
