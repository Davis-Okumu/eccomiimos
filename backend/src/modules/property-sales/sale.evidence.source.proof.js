import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
} from './commercial.policy.js';

import {
    COMMERCIAL_OPERATIONS as OP,
    isHighRiskCommercialOperation,
} from './commercial.permissions.js';

import {
    normalizeCommercialProofTarget,
    hashCommercialMutationIntent,
    equalProofHashes,
} from './commercial.proof.policy.js';

import {
    EVIDENCE_SOURCE_INTENT,
    createEvidenceSourceRegistrationIntent,
    createEvidenceSourceVerificationIntent,
    createEvidenceSourceRevocationIntent,
    assertEvidenceSourceIntentActor,
    assertMatchingEvidenceRegistrationIntents,
} from './sale.evidence.source.intent.js';

import {
    assertCommercialTransaction,
} from './commercial.transaction.js';

const PURPOSES = Object.freeze({
    [OP.EVIDENCE_SOURCE_REGISTER]:
        EVIDENCE_SOURCE_INTENT.REGISTER,

    [OP.EVIDENCE_SOURCE_VERIFY]:
        EVIDENCE_SOURCE_INTENT.VERIFY,

    [OP.EVIDENCE_SOURCE_REVOKE]:
        EVIDENCE_SOURCE_INTENT.REVOKE,
});

function requireCondition(condition) {
    if (!condition) {
        throw new AuthorizationError();
    }
}

function sameId(left, right) {
    return normalizeDatabaseId(left) ===
        normalizeDatabaseId(right);
}

export function isEvidenceSourceOperation(operation) {
    return (
        typeof operation === 'string' &&
        Object.hasOwn(PURPOSES, operation)
    );
}

function assertOperation(operation) {
    requireCondition(
        isEvidenceSourceOperation(operation) &&
        isHighRiskCommercialOperation(operation),
    );

    return operation;
}

export function normalizeEvidenceSourceProofIntent(
    operation,
    intent,
) {
    assertOperation(operation);

    requireCondition(
        intent &&
        typeof intent === 'object' &&
        !Array.isArray(intent) &&
        intent.purpose === PURPOSES[operation],
    );

    let canonical;

    switch (operation) {
        case OP.EVIDENCE_SOURCE_REGISTER:
            canonical =
                createEvidenceSourceRegistrationIntent(
                    intent.resourcePublicId,
                    intent,
                );
            break;

        case OP.EVIDENCE_SOURCE_VERIFY:
            canonical =
                createEvidenceSourceVerificationIntent(
                    intent.resourcePublicId,
                    intent,
                );
            break;

        case OP.EVIDENCE_SOURCE_REVOKE:
            canonical =
                createEvidenceSourceRevocationIntent({
                    sourcePublicId:
                        intent.sourcePublicId,

                    resourcePublicId:
                        intent.resourcePublicId,

                    resourceRowVersion:
                        intent.resourceRowVersion,

                    input: {
                        sourceId: intent.sourceId,

                        administratorId:
                            intent.administratorId,

                        reasonCode:
                            intent.reasonCode,
                    },
                });
            break;

        default:
            throw new AuthorizationError();
    }

    requireCondition(
        equalProofHashes(
            hashCommercialMutationIntent(intent),
            hashCommercialMutationIntent(canonical),
        ),
    );

    return canonical;
}

export function buildEvidenceSourceProofTarget({
    operation,
    intent,
    administratorId,
}) {
    const canonical =
        normalizeEvidenceSourceProofIntent(
            operation,
            intent,
        );

    assertEvidenceSourceIntentActor(
        canonical,
        administratorId,
    );

    const resourceVersion =
        operation === OP.EVIDENCE_SOURCE_REVOKE
            ? canonical.resourceRowVersion
            : canonical.target.resourceRowVersion;

    const target = Object.freeze({
        operation,

        resourceId:
            normalizePublicId(
                canonical.resourcePublicId,
            ),

        resourceVersion:
            normalizeDatabaseId(
                resourceVersion,
            ),

        intent: canonical,
    });

    normalizeCommercialProofTarget(target);

    return target;
}

export function assertEvidenceSourceProofBinding({
    identity,
    target,
    intent,
}) {
    requireCondition(
        identity &&
        target &&
        isEvidenceSourceOperation(target.operation),
    );

    const expected =
        buildEvidenceSourceProofTarget({
            operation: target.operation,
            intent,

            administratorId:
                identity.administratorId,
        });

    const normalized =
        normalizeCommercialProofTarget(expected);

    requireCondition(
        normalizePublicId(target.resourceId) ===
            normalized.resourceId &&

        sameId(
            target.resourceVersion,
            normalized.resourceVersion,
        ) &&

        equalProofHashes(
            target.intentHash,
            normalized.intentHash,
        ),
    );

    return expected.intent;
}

function assertLockedResource(
    property,
    resource,
    target,
) {
    requireCondition(
        property &&
        resource &&
        target &&
        sameId(property.id, resource.property_id) &&

        normalizePublicId(resource.public_id) ===
            target.resourceId &&

        sameId(
            resource.row_version,
            target.resourceVersion,
        ),
    );
}

function assertRegistrationRelationship(
    property,
    resource,
    intent,
) {
    const target = intent.target;

    const expectedResourceId =
        target.reservationId ?? target.saleId;

    requireCondition(
        sameId(property.id, target.propertyId) &&
        sameId(resource.id, expectedResourceId),
    );
}

function requireProofToken(value) {
    requireCondition(
        typeof value === 'string' &&
        /^[A-Za-z0-9_-]{43}$/.test(value),
    );
}

export function createEvidenceSourceProofConsumer({
    security,
} = {}) {
    requireCondition(
        typeof security?.authorizeResourceMutation ===
            'function',
    );

    async function consume({
        authorizationContext,
        administratorId,
        operation,
        intent,
        property,
        resource,
        proofToken,
    }, connection) {
        assertCommercialTransaction(connection);

        requireProofToken(proofToken);

        const target =
            buildEvidenceSourceProofTarget({
                operation,
                intent,
                administratorId,
            });

        assertLockedResource(
            property,
            resource,
            target,
        );

        if (operation !== OP.EVIDENCE_SOURCE_REVOKE) {
            assertRegistrationRelationship(
                property,
                resource,
                target.intent,
            );
        }

        const result =
            await security.authorizeResourceMutation({
                authorizationContext,
                administratorId,
                operation,
                property,
                resource,
                proofToken,
                intent: target.intent,
            }, connection);

        requireCondition(result === true);

        return true;
    }

    async function consumeIndependentRegistration({
        registrarContext,
        verifierContext,
        registrarId,
        verifierId,
        registrarProofToken,
        verifierProofToken,
        registrationIntent,
        verificationIntent,
        property,
        resource,
    }, connection) {
        assertCommercialTransaction(connection);

        requireCondition(
            registrarContext &&
            verifierContext &&
            registrarContext !== verifierContext &&

            !sameId(registrarId, verifierId),
        );

        requireProofToken(registrarProofToken);
        requireProofToken(verifierProofToken);

        requireCondition(
            registrarProofToken !== verifierProofToken,
        );

        const registration =
            normalizeEvidenceSourceProofIntent(
                OP.EVIDENCE_SOURCE_REGISTER,
                registrationIntent,
            );

        const verification =
            normalizeEvidenceSourceProofIntent(
                OP.EVIDENCE_SOURCE_VERIFY,
                verificationIntent,
            );

        assertMatchingEvidenceRegistrationIntents(
            registration,
            verification,
        );

        assertEvidenceSourceIntentActor(
            registration,
            registrarId,
        );

        assertEvidenceSourceIntentActor(
            verification,
            verifierId,
        );

        await consume({
            authorizationContext: registrarContext,
            administratorId: registrarId,
            operation: OP.EVIDENCE_SOURCE_REGISTER,
            intent: registration,
            property,
            resource,
            proofToken: registrarProofToken,
        }, connection);

        await consume({
            authorizationContext: verifierContext,
            administratorId: verifierId,
            operation: OP.EVIDENCE_SOURCE_VERIFY,
            intent: verification,
            property,
            resource,
            proofToken: verifierProofToken,
        }, connection);

        return true;
    }

    return Object.freeze({
        consumeIndependentRegistration,
    });
}

export const EVIDENCE_SOURCE_PROOF_CAPABILITIES =
    Object.freeze({
        explicitOperationAllowlist: true,
        canonicalIntentReconstruction: true,
        canonicalIntentHashComparison: true,
        administratorBinding: true,
        resourcePublicIdBinding: true,
        resourceVersionBinding: true,
        propertyRelationshipBinding: true,
        independentRegistrationProofs: true,
        independentVerificationProofs: true,
        sharedProofConsumptionBoundary: true,
        originatingTransactionRequired: true,
        standaloneConsumptionTransaction: false,
        revocationConsumptionExposed: false,
        centralEligibilityIntegrated: false,
        centralIntentDispatchIntegrated: false,
        activationReady: false,
    });
