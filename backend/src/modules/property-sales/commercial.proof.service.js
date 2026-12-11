import {
    prepareCommercialProofIntent,
} from './sale.evidence.proof-intent.js';

import {
    withCommercialTransaction,
    assertCommercialTransaction,
} from './commercial.transaction.js';

import {
    AuthenticationError,
    AuthorizationError,
    InvalidCredentialsError,
} from '../../errors/index.js';

import {
    assertAuditContext,
} from '../audit/audit.context.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
} from './commercial.policy.js';

import {
    COMMERCIAL_PROOF_POLICY,
    createCommercialProofToken,
    hashCommercialProofToken,
    normalizeProofIdentity,
    normalizeProofRequestId,
    normalizeCommercialProofTarget,
    assertCommercialProofBinding,
} from './commercial.proof.policy.js';

import {
    insertCommercialAuthorizationProof,
    lockCommercialAuthorizationProof,
    consumeCommercialAuthorizationProof,
    revokeCommercialSessionProofs,
    revokeCommercialResourceProofs,
} from './commercial.proof.repository.js';

function requireFunction(value, name) {
    if (typeof value !== 'function') {
        throw new TypeError(
            `Required commercial proof dependency: ${name}.`,
        );
    }
}

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function'
    ) {
        throw new TypeError(
            'Originating transaction executor required.',
        );
    }
}

function assertSingleMutation(result) {
    if (result?.affectedRows !== 1) {
        throw new Error(
            'Commercial proof persistence failed.',
        );
    }
}

function assertActor(
    identity,
    authorized,
) {
    if (
        !authorized ||
        normalizeDatabaseId(
            authorized.administratorId,
        ) !== identity.administratorId
    ) {
        throw new AuthorizationError();
    }

    const context = assertAuditContext(
        authorized.auditContext,
    );

    if (
        context.actorType !== 'admin' ||
        context.source !== 'http' ||
        normalizeDatabaseId(
            context.administratorId,
        ) !== identity.administratorId
    ) {
        throw new AuthorizationError();
    }

    return context;
}

function normalizeCredentials(credentials) {
    if (
        !credentials ||
        typeof credentials.currentPassword !== 'string' ||
        credentials.currentPassword.length === 0 ||
        Buffer.byteLength(
            credentials.currentPassword,
            'utf8',
        ) > 1024 ||
        typeof credentials.code !== 'string' ||
        !/^\d{6}$/.test(credentials.code)
    ) {
        return null;
    }

    return Object.freeze({
        currentPassword:
            credentials.currentPassword,

        code:
            credentials.code,
    });
}

export function createCommercialProofService({
    resolveTrustedAdministratorIdentity,
    authorizeAdministratorOperation,
    verifyIssuanceCredentials,
    assertCurrentSession,
    assertTargetEligibility,
    recordProofAudit,
} = {}) {
    for (const [name, dependency] of Object.entries({
        resolveTrustedAdministratorIdentity,
        authorizeAdministratorOperation,
        verifyIssuanceCredentials,
        assertCurrentSession,
        assertTargetEligibility,
        recordProofAudit,
    })) {
        requireFunction(dependency, name);
    }

    async function resolveIdentity(
        authorizationContext,
    ) {
        const identity =
            await resolveTrustedAdministratorIdentity(
                authorizationContext,
            );

        if (!identity) {
            throw new AuthenticationError();
        }

        return normalizeProofIdentity(identity);
    }

    async function authorize(
        authorizationContext,
        operation,
        identity,
    ) {
        const actor =
            await authorizeAdministratorOperation(
                authorizationContext,
                operation,
            );

        return assertActor(identity, actor);
    }

    async function audit(
        context,
        action,
        proofId,
        connection,
    ) {
        const result = await recordProofAudit(
            Object.freeze({
                auditContext: context,
                action,
                proofId: normalizePublicId(proofId),
            }),
            connection,
        );

        assertSingleMutation(result);
    }

    async function issueProof({
        authorizationContext,
        operation,
        resourceId,
        resourceVersion,
        intent,
        credentials,
    }) {
        const identity = await resolveIdentity(
            authorizationContext,
        );

        const canonicalIntent =
            prepareCommercialProofIntent(
                operation,
                intent,
            );

        const target =
            normalizeCommercialProofTarget({
                operation,
                resourceId,
                resourceVersion,
                intent: canonicalIntent,
            });

        const auditContext = await authorize(
            authorizationContext,
            target.operation,
            identity,
        );

        const requestId =
            normalizeProofRequestId(
                auditContext.requestId,
            );

        const credentialInput =
            normalizeCredentials(credentials);

        const generated =
            createCommercialProofToken();

        const tokenHash =
            hashCommercialProofToken(
                generated.token,
            );

        const result = await withCommercialTransaction(
            async connection => {
                assertCommercialTransaction(connection);

                // The concrete credential verifier must
                // acquire account/session/MFA locks in
                // the existing canonical order.
                //
                // Credential rejection must be returned,
                // not thrown after recording a failure.

                const verification =
                    await verifyIssuanceCredentials({
                        authorizationContext,
                        identity,
                        credentials: credentialInput,
                        requestId,
                    }, connection);

                if (
                    verification?.verified !== true
                ) {
                    return Object.freeze({
                        issued: false,
                    });
                }

                const current =
                    await assertCurrentSession({
                        authorizationContext,
                        identity,
                    }, connection);

                if (current !== true) {
                    throw new AuthenticationError();
                }

                const eligible =
                    await assertTargetEligibility({
                        authorizationContext,
                        identity,
                        target,
                        intent: canonicalIntent,
                    }, connection);

                if (eligible !== true) {
                    throw new AuthorizationError();
                }

                const inserted =
                    await insertCommercialAuthorizationProof({
                        ...identity,
                        ...target,

                        publicId:
                            generated.publicId,

                        tokenHash,
                        requestId,
                    }, connection);

                assertSingleMutation(inserted);

                await audit(
                    auditContext,
                    'issued',
                    generated.publicId,
                    connection,
                );

                return Object.freeze({
                    issued: true,
                });
            },
        );

        // The failed-credential transaction has
        // committed before returning this error.

        if (result?.issued !== true) {
            throw new InvalidCredentialsError();
        }

        // The plaintext proof token is returned only
        // after successful transaction completion.

        return Object.freeze({
            proofId: generated.publicId,
            proofToken: generated.token,
            expiresIn:
                COMMERCIAL_PROOF_POLICY.lifetimeSeconds,
            operation: target.operation,
            resourceId: target.resourceId,
            resourceVersion: target.resourceVersion,
        });
    }

    async function verifyAndConsumeProof({
        authorizationContext,
        administratorId,
        operation,
        resourceId,
        resourceVersion,
        intent,
        proofToken,
    }, connection) {
        assertCommercialTransaction(connection);

        const identity = await resolveIdentity(
            authorizationContext,
        );

        if (
            identity.administratorId !==
            normalizeDatabaseId(administratorId)
        ) {
            throw new AuthorizationError();
        }

        const canonicalIntent =
            prepareCommercialProofIntent(
                operation,
                intent,
            );

        const target =
            normalizeCommercialProofTarget({
                operation,
                resourceId,
                resourceVersion,
                intent: canonicalIntent,
            });

        const auditContext = await authorize(
            authorizationContext,
            operation,
            identity,
        );

        const current =
            await assertCurrentSession({
                authorizationContext,
                identity,
            }, connection);

        if (current !== true) {
            throw new AuthenticationError();
        }

        // Recheck current permissions and target eligibility
        // while holding the access-control serialization lock.
        //
        // Issuance-time authorization is not sufficient
        // authority for a later financial mutation.

        const eligible =
            await assertTargetEligibility({
                authorizationContext,
                identity,
                target,
                intent: canonicalIntent,
            }, connection);

        if (eligible !== true) {
            throw new AuthorizationError();
        }

        const tokenHash =
            hashCommercialProofToken(
                proofToken,
            );

        const proof =
            await lockCommercialAuthorizationProof(
                tokenHash,
                connection,
            );

        assertCommercialProofBinding(
            proof,
            identity,
            target,
        );

        const consumed =
            await consumeCommercialAuthorizationProof({
                ...identity,
                ...target,

                id: normalizeDatabaseId(
                    proof.id,
                ),

                requestId:
                    normalizeProofRequestId(
                        auditContext.requestId,
                    ),
            }, connection);

        assertSingleMutation(consumed);

        await audit(
            auditContext,
            'consumed',
            proof.public_id,
            connection,
        );

        return true;
    }

    return Object.freeze({
        issueProof,
        verifyAndConsumeProof,
    });
}

// Internal repository-facing lifecycle helpers.
// These are not public HTTP handlers.

export async function invalidateCommercialSessionProofs(
    input,
    connection,
) {
    requireTransaction(connection);

    return revokeCommercialSessionProofs({
        administratorId: normalizeDatabaseId(
            input.administratorId,
        ),

        sessionId: normalizeDatabaseId(
            input.sessionId,
        ),
    }, connection);
}

export async function invalidateCommercialResourceProofs(
    input,
    connection,
) {
    requireTransaction(connection);

    return revokeCommercialResourceProofs({
        resourceId: normalizePublicId(
            input.resourceId,
        ),

        resourceVersion: normalizeDatabaseId(
            input.resourceVersion,
        ),
    }, connection);
}

export const COMMERCIAL_PROOF_CAPABILITIES =
    Object.freeze({
        persistentProofStorage: true,
        cryptographicallyRandomTokens: true,
        hashedTokenStorage: true,
        administratorBinding: true,
        sessionBinding: true,
        operationBinding: true,
        resourceVersionBinding: true,
        mutationIntentBinding: true,
        databaseExpirationEnforcement: true,
        transactionalConsumption: true,
        coordinatorIssuedTransactionRequired: true,
        consumptionTimeEligibilityRequired: true,
        transactionalAuditContract: true,
        credentialFailureCommitContract: true,
        sessionRevocationSupport: true,
        resourceRevocationSupport: true,
        implicitCredentialApproval: false,
        plaintextTokenPersistence: false,
        standaloneConsumptionTransaction: false,
        activationReady: false,
    });
