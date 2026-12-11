import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    assertAuditContext,
} from '../audit/audit.context.js';

import {
    normalizeDatabaseId,
} from './commercial.policy.js';

import {
    COMMERCIAL_OPERATIONS as OP,
} from './commercial.permissions.js';

import {
    assertCommercialTransaction,
} from './commercial.transaction.js';

import {
    COMMERCIAL_ACTIVATION_ENABLED,
} from './commercial.composition.js';

import {
    EVIDENCE_SOURCE_INTENT,
    createEvidenceSourceRegistrationIntent,
    createEvidenceSourceVerificationIntent,
    assertEvidenceSourceIntentActor,
    assertMatchingEvidenceRegistrationIntents,
} from './sale.evidence.source.intent.js';

const OPERATIONS = Object.freeze({
    [EVIDENCE_SOURCE_INTENT.REGISTER]:
        OP.EVIDENCE_SOURCE_REGISTER,

    [EVIDENCE_SOURCE_INTENT.VERIFY]:
        OP.EVIDENCE_SOURCE_VERIFY,

    [EVIDENCE_SOURCE_INTENT.REVOKE]:
        OP.EVIDENCE_SOURCE_REVOKE,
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

function resolveOperation(purpose) {
    requireCondition(
        typeof purpose === 'string' &&
        Object.hasOwn(OPERATIONS, purpose),
    );

    return OPERATIONS[purpose];
}

export function createEvidenceSourceAuthorization({
    security,
} = {}) {
    for (const dependency of [
        'authorizeAdministratorOperation',
        'assertFreshOperationAuthorization',
    ]) {
        if (typeof security?.[dependency] !== 'function') {
            throw new TypeError(
                `Commercial security dependency required: ${dependency}.`,
            );
        }
    }

    async function authorizeActor({
        authorizationContext,
        purpose,
    }, connection) {
        requireCondition(
            COMMERCIAL_ACTIVATION_ENABLED === true,
        );

        assertCommercialTransaction(connection);

        const operation = resolveOperation(purpose);

        const initial =
            await security.authorizeAdministratorOperation(
                authorizationContext,
                operation,
            );

        const administratorId =
            normalizeDatabaseId(
                initial.administratorId,
            );

        const current =
            await security.assertFreshOperationAuthorization({
                authorizationContext,
                administratorId,
                operation,
            }, connection);

        requireCondition(
            sameId(
                current.administratorId,
                administratorId,
            ),
        );

        const auditContext =
            assertAuditContext(
                current.auditContext,
            );

        requireCondition(
            auditContext.actorType === 'admin' &&
            auditContext.source === 'http' &&
            sameId(
                auditContext.administratorId,
                administratorId,
            ),
        );

        return Object.freeze({
            administratorId,
            operation,
            auditContext,
        });
    }

    async function authorizeIndependentRegistration({
        registrarContext,
        verifierContext,
        resourcePublicId,
        registration,
    }, connection) {
        assertCommercialTransaction(connection);

        requireCondition(
            Boolean(registrarContext) &&
            Boolean(verifierContext) &&
            registrarContext !== verifierContext,
        );

        const registrar = await authorizeActor({
            authorizationContext: registrarContext,
            purpose: EVIDENCE_SOURCE_INTENT.REGISTER,
        }, connection);

        const verifier = await authorizeActor({
            authorizationContext: verifierContext,
            purpose: EVIDENCE_SOURCE_INTENT.VERIFY,
        }, connection);

        requireCondition(
            registrar.administratorId !==
                verifier.administratorId,
        );

        const trustedRegistration = {
            ...registration,

            registeredByAdministratorId:
                registrar.administratorId,

            verifiedByAdministratorId:
                verifier.administratorId,
        };

        const registrationIntent =
            createEvidenceSourceRegistrationIntent(
                resourcePublicId,
                trustedRegistration,
            );

        const verificationIntent =
            createEvidenceSourceVerificationIntent(
                resourcePublicId,
                trustedRegistration,
            );

        assertEvidenceSourceIntentActor(
            registrationIntent,
            registrar.administratorId,
        );

        assertEvidenceSourceIntentActor(
            verificationIntent,
            verifier.administratorId,
        );

        assertMatchingEvidenceRegistrationIntents(
            registrationIntent,
            verificationIntent,
        );

        return Object.freeze({
            registrar,
            verifier,
            registrationIntent,
            verificationIntent,
        });
    }

    return Object.freeze({
        authorizeActor,
        authorizeIndependentRegistration,
    });
}

export const EVIDENCE_SOURCE_AUTHORIZATION_CAPABILITIES =
    Object.freeze({
        centralOperationRegistry: true,
        sharedCommercialSecurity: true,
        independentAdministratorAuthorization: true,
        freshPermissionVerification: true,
        trustedAdministratorIdentity: true,
        trustedAuditContext: true,
        matchingRegistrationIntents: true,
        originatingTransactionRequired: true,
        explicitActivationGuard: true,
        clientSuppliedAdministratorIdentityTrusted: false,
        proofConsumptionIntegrated: false,
        documentLockingIntegrated: false,
        administrationServiceIntegrated: false,
        httpInterfacesRegistered: false,
        activationReady: false,
    });