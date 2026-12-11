import {
    withTransaction,
} from '../../database/transaction.js';

import {
    CONSENT_DECISION,
} from '../consent/consent.constants.js';

import {
    createCommunicationConsentService,
} from '../consent/consent.service.js';

import {
    createCommunicationSuppressionService,
} from '../suppressions/suppression.service.js';

import {
    normalizeAccountRecipient,
    assertCommunicationPurpose,
} from '../preferences/preference.policy.js';

import {
    verifyAccountCommunicationRecipient,
    resolveAccountCommunicationPreference,
} from '../preferences/preference.service.js';

import {
    resolveTrustedPreferenceMapping,
} from '../preferences/preference.mapping.js';

import {
    assertTrustedMessageClassification,
} from '../purposes/purpose.policy.js';

import {
    ELIGIBILITY_REASON,
    evaluateCommunicationEligibility,
    evaluateCommunicationDelivery,
} from './eligibility.policy.js';

const CONSENT_REQUIRED_PURPOSES = new Set([
    'marketing',
    'newsletter',
    'reminder',
]);

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.commit !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'A transaction connection is required.',
        );
    }
}

function denied(reason) {
    return Object.freeze({
        eligible: false,
        reason,
        deliveryAllowed: false,
        deliveryReason: reason,
    });
}

function projectResult(context) {
    const eligibility =
        evaluateCommunicationEligibility(context);

    const delivery =
        evaluateCommunicationDelivery(context);

    return Object.freeze({
        eligible: eligibility.eligible,
        reason: eligibility.reason,
        deliveryAllowed: delivery.eligible,
        deliveryReason: delivery.reason,
    });
}

export function createCommunicationEligibilityService({
    secret,
}) {
    const consent =
        createCommunicationConsentService({
            secret,
        });

    const suppressions =
        createCommunicationSuppressionService({
            secret,
        });

    /**
     * Resolve account eligibility facts within a single
     * caller-owned transaction.
     *
     * Domain authorization remains disabled until an
     * authoritative domain event can be verified.
     */
    async function inspectAccountFacts(
        recipient,
        purpose,
        notificationType,
        connection,
    ) {
        requireTransaction(connection);

        const recipientVerified =
            await verifyAccountCommunicationRecipient(
                recipient,
                connection,
                { lock: true },
            );

        if (recipientVerified !== true) {
            return denied(
                ELIGIBILITY_REASON.RECIPIENT_NOT_VERIFIED,
            );
        }

        const suppressionRows =
            await suppressions.resolveSuppressions(
                recipient,
                connection,
            );

        const preference =
            await resolveAccountCommunicationPreference(
                {
                    owner: recipient.owner,
                    channel: recipient.channel,
                    purpose,
                    ...(notificationType === null
                        ? {}
                        : { notificationType }),
                },
                connection,
            );

        let decision = Object.freeze({
            decision: CONSENT_DECISION.UNKNOWN,
            policyVersion: null,
        });

        if (CONSENT_REQUIRED_PURPOSES.has(purpose)) {
            decision = await consent.resolveConsent(
                {
                    ...recipient,
                    purpose,
                },
                connection,
            );
        }

        return projectResult({
            purpose,
            recipientVerified: true,

            // Never accept authorization from input.
            purposeAuthorized: false,

            preferenceEnabled:
                preference.enabled === true,

            consentDecision:
                decision.decision,

            consentPolicyVersion:
                decision.policyVersion,

            subscriptionConfirmed: false,

            suppressions: suppressionRows,
        });
    }

    /**
     * Compatibility interface for existing internal
     * account eligibility consumers.
     *
     * An arbitrary purpose cannot authorize delivery.
     */
    async function inspectAccountEligibility(input) {
        const recipient =
            normalizeAccountRecipient(input);

        const purpose =
            assertCommunicationPurpose(input.purpose);

        return withTransaction(
            async (connection) =>
                inspectAccountFacts(
                    recipient,
                    purpose,
                    null,
                    connection,
                ),
            {
                isolationLevel: 'READ COMMITTED',
            },
        );
    }

    /**
     * Trusted message inspection using the registered
     * template, message classification and account owner.
     *
     * Must be called within the same transaction as the
     * authoritative message or domain operation.
     */
    async function inspectTrustedMessageEligibility(
        input,
        connection,
    ) {
        requireTransaction(connection);

        const classification =
            assertTrustedMessageClassification(input);

        const mapping =
            resolveTrustedPreferenceMapping({
                templateCode:
                    classification.templateCode,

                channel:
                    classification.channel,
            });

        if (
            !mapping.mapped ||
            mapping.purpose !== classification.purpose ||
            mapping.recipientType !==
                classification.owner.ownerType
        ) {
            return denied(
                ELIGIBILITY_REASON.PREFERENCE_DISABLED,
            );
        }

        const recipient =
            normalizeAccountRecipient({
                owner: classification.owner,
                channel: classification.channel,
                purpose: classification.purpose,
                recipient: input.recipient,
            });

        return inspectAccountFacts(
            recipient,
            classification.purpose,
            mapping.notificationType,
            connection,
        );
    }

    /**
     * Standalone trusted inspection with transaction
     * ownership managed by this service.
     */
    async function inspectTrustedMessage(input) {
        return withTransaction(
            async (connection) =>
                inspectTrustedMessageEligibility(
                    input,
                    connection,
                ),
            {
                isolationLevel: 'READ COMMITTED',
            },
        );
    }

    /**
     * No provider delivery can be authorized until the
     * domain authorization and delivery lifecycle exist.
     */
    async function assertDeliveryAllowed() {
        throw new Error(
            'Communication delivery activation is disabled.',
        );
    }

    function getCapabilities() {
        return Object.freeze({
            accountRecipientVerification: true,
            consentLookup: true,
            suppressionLookup: true,
            preferenceResolution: true,
            eligibilityInspection: true,

            persistentFingerprintVerification: true,
            trustedPurposeRegistryReady: true,
            trustedPreferenceMappingReady: true,
            trustedMessageInspection: true,
            callerOwnedTransactionSupported: true,

            callerSelectedNotificationType: false,
            callerSelectedDomainAuthorization: false,

            domainAuthorizationReady: false,
            newsletterEligibilityReady: false,
            protectedMessageIntegrationReady: false,
            suppressionReleaseReady: false,
            deliveryActivationReady: false,
        });
    }

    return Object.freeze({
        inspectAccountEligibility,
        inspectTrustedMessageEligibility,
        inspectTrustedMessage,
        assertDeliveryAllowed,
        getCapabilities,
    });
}
