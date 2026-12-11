import {
    CONSENT_DECISION,
    CONSENT_POLICY_VERSION,
} from '../consent/consent.constants.js';

import {
    SUPPRESSION_SCOPE,
} from '../suppressions/suppression.policy.js';

export const ELIGIBILITY_REASON = Object.freeze({
    ELIGIBLE: 'eligible',
    AUTHENTICATION_ISOLATED: 'authentication_isolated',
    INVALID_PURPOSE: 'invalid_purpose',
    RECIPIENT_NOT_VERIFIED: 'recipient_not_verified',
    PURPOSE_NOT_AUTHORIZED: 'purpose_not_authorized',
    RECIPIENT_SUPPRESSED: 'recipient_suppressed',
    PREFERENCE_DISABLED: 'preference_disabled',
    CONSENT_REQUIRED: 'consent_required',
    CONSENT_POLICY_OUTDATED: 'consent_policy_outdated',
    SUBSCRIPTION_NOT_CONFIRMED: 'subscription_not_confirmed',
    DELIVERY_DISABLED: 'delivery_disabled',
});

function result(eligible, reason) {
    return Object.freeze({
        eligible,
        reason,
    });
}

export function evaluateCommunicationEligibility(input) {
    if (!input || typeof input !== 'object') {
        throw new TypeError('Eligibility context is required.');
    }

    const {
        purpose,
        recipientVerified,
        purposeAuthorized,
        preferenceEnabled,
        consentDecision,
        consentPolicyVersion,
        subscriptionConfirmed,
        suppressions,
    } = input;

    if (purpose === 'authentication') {
        return result(
            false,
            ELIGIBILITY_REASON.AUTHENTICATION_ISOLATED,
        );
    }

    if (
        ![
            'transactional',
            'marketing',
            'newsletter',
            'reminder',
            'system',
        ].includes(purpose)
    ) {
        return result(false, ELIGIBILITY_REASON.INVALID_PURPOSE);
    }

    if (recipientVerified !== true) {
        return result(
            false,
            ELIGIBILITY_REASON.RECIPIENT_NOT_VERIFIED,
        );
    }

    if (purposeAuthorized !== true) {
        return result(
            false,
            ELIGIBILITY_REASON.PURPOSE_NOT_AUTHORIZED,
        );
    }

    if (!Array.isArray(suppressions)) {
        throw new TypeError('Suppression results are required.');
    }

    const marketing =
        purpose === 'marketing' || purpose === 'newsletter';

    for (const suppression of suppressions) {
        if (
            !suppression ||
            !Object.values(SUPPRESSION_SCOPE).includes(
                suppression.scope,
            )
        ) {
            throw new Error('Invalid suppression result.');
        }

        if (
            suppression.scope === SUPPRESSION_SCOPE.ALL ||
            (
                marketing &&
                suppression.scope === SUPPRESSION_SCOPE.MARKETING
            )
        ) {
            return result(
                false,
                ELIGIBILITY_REASON.RECIPIENT_SUPPRESSED,
            );
        }
    }

    if (preferenceEnabled !== true) {
        return result(
            false,
            ELIGIBILITY_REASON.PREFERENCE_DISABLED,
        );
    }

    if (marketing || purpose === 'reminder') {
        if (consentDecision !== CONSENT_DECISION.OPTED_IN) {
            return result(
                false,
                ELIGIBILITY_REASON.CONSENT_REQUIRED,
            );
        }

        if (consentPolicyVersion !== CONSENT_POLICY_VERSION) {
            return result(
                false,
                ELIGIBILITY_REASON.CONSENT_POLICY_OUTDATED,
            );
        }
    }

    if (
        purpose === 'newsletter' &&
        subscriptionConfirmed !== true
    ) {
        return result(
            false,
            ELIGIBILITY_REASON.SUBSCRIPTION_NOT_CONFIRMED,
        );
    }

    return result(true, ELIGIBILITY_REASON.ELIGIBLE);
}

export function evaluateCommunicationDelivery(input) {
    const eligibility = evaluateCommunicationEligibility(input);

    if (!eligibility.eligible) {
        return eligibility;
    }

    // Activation remains deliberately locked.
    return result(false, ELIGIBILITY_REASON.DELIVERY_DISABLED);
}
