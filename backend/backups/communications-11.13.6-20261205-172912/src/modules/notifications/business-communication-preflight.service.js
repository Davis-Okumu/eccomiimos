import {
    normalizeBusinessCommunicationCandidate,
    requireBusinessCommunicationTransaction,
    readBusinessCommunicationAccount,
    verifyBusinessCommunicationDomainState,
} from './business-communication-domain.repository.js';

/**
 * A successful state check is not delivery authorization.
 *
 * This lock must remain in place until durable event proof,
 * message publication, queue eligibility and operational
 * delivery activation have been integrated and runtime-tested.
 */
export const BUSINESS_COMMUNICATION_DELIVERY_READY = false;

function result(
    input,
    stateVerified,
    eligibilityInspected,
    recipientChecksPassed,
    reason,
) {
    return Object.freeze({
        templateCode: input.templateCode,
        channel: input.channel,
        stateVerified,
        eligibilityInspected,
        recipientChecksPassed,
        domainAuthorizationVerified: false,
        durableEventVerified: false,
        deliveryAllowed: false,
        queueAllowed: false,
        reason,
    });
}

export function createBusinessCommunicationPreflight({
    inspectEligibility,
} = {}) {
    if (typeof inspectEligibility !== 'function') {
        throw new TypeError(
            'Canonical communication eligibility is required.',
        );
    }

    async function inspect(candidate, connection) {
        const input =
            normalizeBusinessCommunicationCandidate(candidate);

        requireBusinessCommunicationTransaction(connection);

        if (
            BUSINESS_COMMUNICATION_DELIVERY_READY !== false
        ) {
            throw new Error(
                'Delivery activation requires a reviewed implementation.',
            );
        }

        // Keep account-first lock ordering consistent with
        // existing online payment reservation protection.
        const account = await readBusinessCommunicationAccount(
            input,
            connection,
        );

        if (!account) {
            return result(
                input,
                false,
                false,
                false,
                'ACCOUNT_RECIPIENT_UNAVAILABLE',
            );
        }

        const stateVerified =
            await verifyBusinessCommunicationDomainState(
                input,
                connection,
            );

        if (!stateVerified) {
            return result(
                input,
                false,
                false,
                false,
                'BUSINESS_STATE_UNAVAILABLE',
            );
        }

        const eligibility = await inspectEligibility(
            Object.freeze({
                clientId: input.clientId,
                administratorId: null,
                templateCode: input.templateCode,
                messageType: input.templateCode,
                channel: input.channel,
                recipient: account.recipient,
            }),
            connection,
        );

        if (
            !eligibility ||
            typeof eligibility.eligible !== 'boolean' ||
            typeof eligibility.deliveryAllowed !== 'boolean'
        ) {
            throw new Error(
                'Invalid canonical eligibility result.',
            );
        }

        // Reject an unexpected attempt to authorize delivery
        // through the eligibility dependency.
        if (eligibility.deliveryAllowed) {
            throw new Error(
                'Unexpected communication delivery authorization.',
            );
        }

        return result(
            input,
            true,
            true,
            eligibility.eligible === true,
            'DELIVERY_ACTIVATION_LOCKED',
        );
    }

    return Object.freeze({
        inspect,
    });
}

export function getBusinessCommunicationPreflightCapabilities() {
    return Object.freeze({
        authoritativeAccountLookup: true,
        authoritativeBusinessStateInspection: true,
        ownerScopedInspection: true,
        registeredTemplateRestriction: true,
        canonicalEligibilityDependency: true,
        callerOwnedTransaction: true,
        sandboxPaymentExclusion: true,
        recipientDataReturned: false,
        durableEventPublication: false,
        domainDeliveryAuthorization: false,
        queueActivation: false,
        externalDelivery: false,
    });
}