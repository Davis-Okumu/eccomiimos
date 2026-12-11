import {
    assertCommunicationPublicId,
    assertPlainRecord,
} from '../communications.policy.js';

const RELEASE_REASON = Object.freeze({
    ADMINISTRATIVE_BLOCK: 'administrative_block',
});

const RELEASE_SOURCE = Object.freeze({
    ADMINISTRATOR: 'administrator',
});

/**
 * Normalize the intended administrative release request.
 *
 * This function validates structure only. It does not
 * establish administrator identity or authorization.
 */
export function normalizeAdministrativeSuppressionRelease(
    input,
) {
    assertPlainRecord(input, [
        'suppressionPublicId',
    ]);

    return Object.freeze({
        suppressionPublicId: assertCommunicationPublicId(
            input.suppressionPublicId,
        ),
    });
}

/**
 * Conservative initial release boundary.
 *
 * Only administrator-originated administrative blocks
 * may be considered by the future administrator workflow.
 *
 * Recipient withdrawals and provider restrictions require
 * independent evidence and dedicated workflows.
 */
export function isAdministrativeSuppressionReleaseCandidate(
    suppression,
) {
    if (!suppression || typeof suppression !== 'object') {
        return false;
    }

    return (
        suppression.reason ===
            RELEASE_REASON.ADMINISTRATIVE_BLOCK &&
        suppression.source ===
            RELEASE_SOURCE.ADMINISTRATOR &&
        suppression.active === true
    );
}

export function getSuppressionReleasePolicyCapabilities() {
    return Object.freeze({
        administrativeBlockClassification: true,
        administratorSourceRequired: true,
        providerComplaintRelease: false,
        hardBounceRelease: false,
        invalidRecipientRelease: false,
        recipientWithdrawalRelease: false,
        automaticRelease: false,
        authorizationEstablishedByPolicy: false,
    });
}
