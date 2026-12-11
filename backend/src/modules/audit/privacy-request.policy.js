import {
    assertAuditDatabaseId,
} from './audit.policy.js';

export const PRIVACY_REQUEST_TYPE = Object.freeze({
    ACCESS: 'access',
    RECTIFICATION: 'rectification',
    ERASURE: 'erasure',
    RESTRICTION: 'restriction',
    PORTABILITY: 'portability',
    OBJECTION: 'objection',
    WITHDRAW_CONSENT: 'withdraw_consent',
});

export const PRIVACY_REQUEST_STATUS = Object.freeze({
    PENDING: 'pending',
    AWAITING_VERIFICATION: 'awaiting_verification',
    VERIFIED: 'verified',
    IN_PROGRESS: 'in_progress',
    COMPLETED: 'completed',
    REJECTED: 'rejected',
    CANCELLED: 'cancelled',
});

export const PRIVACY_REQUEST_TRANSITIONS = Object.freeze({
    pending: Object.freeze([
        'awaiting_verification',
        'cancelled',
    ]),

    awaiting_verification: Object.freeze([
        'verified',
        'rejected',
        'cancelled',
    ]),

    verified: Object.freeze([
        'in_progress',
        'cancelled',
    ]),

    in_progress: Object.freeze([
        'completed',
        'rejected',
    ]),

    completed: Object.freeze([]),
    rejected: Object.freeze([]),
    cancelled: Object.freeze([]),
});

export const PRIVACY_REQUEST_POLICY = Object.freeze({
    maximumDescriptionLength: 2000,
    maximumPageSize: 100,
    requireAuthenticatedClient: true,
    requireClientOwnership: true,
    requireIdentityVerification: true,
    requireAdministratorAuthorization: true,
    requireManualErasureReview: true,
    requireLegalRetentionReview: true,
    allowAutomaticErasure: false,
    allowPublicRequestLookup: false,
    allowClientStatusOverride: false,
    allowClientAssignmentOverride: false,
    requireLifecycleAudit: true,
});

export function assertPrivacyRequestType(requestType) {
    if (
        !Object.values(
            PRIVACY_REQUEST_TYPE,
        ).includes(requestType)
    ) {
        throw new TypeError('Invalid privacy request type.');
    }

    return requestType;
}

export function assertPrivacyRequestStatus(status) {
    if (
        !Object.values(
            PRIVACY_REQUEST_STATUS,
        ).includes(status)
    ) {
        throw new TypeError('Invalid privacy request status.');
    }

    return status;
}

export function canTransitionPrivacyRequest(
    currentStatus,
    nextStatus,
) {
    assertPrivacyRequestStatus(currentStatus);
    assertPrivacyRequestStatus(nextStatus);

    return PRIVACY_REQUEST_TRANSITIONS[
        currentStatus
    ].includes(nextStatus);
}

export function assertPrivacyRequestTransition(
    currentStatus,
    nextStatus,
) {
    if (
        !canTransitionPrivacyRequest(
            currentStatus,
            nextStatus,
        )
    ) {
        throw new Error('Invalid privacy request transition.');
    }

    return nextStatus;
}

export function isTerminalPrivacyRequest(status) {
    assertPrivacyRequestStatus(status);

    return PRIVACY_REQUEST_TRANSITIONS[
        status
    ].length === 0;
}

export function assertPrivacyRequestOwnership(
    auth,
    request,
) {
    if (
        !auth ||
        auth.actorType !== 'client' ||
        !auth.sessionId ||
        !request
    ) {
        throw new Error('Privacy request access denied.');
    }

    const actorId = assertAuditDatabaseId(
        auth.actorId,
    );

    const ownerId = assertAuditDatabaseId(
        request.client_id,
    );

    if (actorId !== ownerId) {
        throw new Error('Privacy request access denied.');
    }

    return request;
}

export function assertPrivacyRequestVerified(request) {
    if (
        !request ||
        !request.verified_at
    ) {
        throw new Error(
            'Privacy request identity verification required.',
        );
    }

    return request;
}

export function normalizePrivacyRequestDescription(
    description,
) {
    if (
        description === null ||
        description === undefined
    ) {
        return null;
    }

    if (typeof description !== 'string') {
        throw new TypeError('Invalid privacy request description.');
    }

    const normalized = description
        .replace(/\r\n?/g, '\n')
        .trim();

    if (
        normalized.length >
        PRIVACY_REQUEST_POLICY.maximumDescriptionLength
    ) {
        throw new RangeError('Privacy request description too long.');
    }

    return normalized || null;
}
