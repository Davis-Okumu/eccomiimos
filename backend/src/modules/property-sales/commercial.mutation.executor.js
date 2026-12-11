import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
} from './commercial.policy.js';

import {
    assertCommercialTransaction,
} from './commercial.transaction.js';

import {
    buildCommercialMutationTarget,
} from './commercial.intent.js';

import {
    COMMERCIAL_ACTIVATION_ENABLED,
} from './commercial.composition.js';

function requireFunction(value, name) {
    if (typeof value !== 'function') {
        throw new TypeError(
            `Required mutation dependency: ${name}.`,
        );
    }
}

function assertSameId(left, right) {
    if (
        normalizeDatabaseId(left) !==
        normalizeDatabaseId(right)
    ) {
        throw new AuthorizationError();
    }
}

function assertVersion(resource, expectedVersion) {
    if (
        normalizeDatabaseId(resource.row_version) !==
        normalizeDatabaseId(expectedVersion)
    ) {
        throw new AuthorizationError();
    }
}

export function createCommercialMutationExecutor({
    security,
    operation,
    lockResources,
    validateFinancialState,
    constructIntent,
    performMutation,
    recordMutationAudit,
}) {
    if (!security) {
        throw new TypeError(
            'Composed commercial security required.',
        );
    }

    requireFunction(
        security.executeCommercialMutation,
        'executeCommercialMutation',
    );

    requireFunction(
        security.authorizeAdministratorOperation,
        'authorizeAdministratorOperation',
    );

    requireFunction(
        security.assertFreshOperationAuthorization,
        'assertFreshOperationAuthorization',
    );

    requireFunction(
        security.authorizeResourceMutation,
        'authorizeResourceMutation',
    );

    requireFunction(lockResources, 'lockResources');

    requireFunction(
        validateFinancialState,
        'validateFinancialState',
    );

    requireFunction(constructIntent, 'constructIntent');
    requireFunction(performMutation, 'performMutation');

    requireFunction(
        recordMutationAudit,
        'recordMutationAudit',
    );

    return async function execute({
        authorizationContext,
        resourceId,
        resourceVersion,
        proofToken,
        input,
    }) {
        if (!COMMERCIAL_ACTIVATION_ENABLED) {
            throw new AuthorizationError();
        }

        const publicId = normalizePublicId(resourceId);
        const expectedVersion =
            normalizeDatabaseId(resourceVersion);

        if (
            typeof proofToken !== 'string' ||
            proofToken.length === 0 ||
            proofToken.length > 256
        ) {
            throw new AuthorizationError();
        }

        const authorized =
            await security.authorizeAdministratorOperation(
                authorizationContext,
                operation,
            );

        const administratorId =
            normalizeDatabaseId(
                authorized.administratorId,
            );

        return security.executeCommercialMutation(
            async connection => {
                assertCommercialTransaction(connection);

                const currentActor =
                    await security
                        .assertFreshOperationAuthorization({
                            authorizationContext,
                            administratorId,
                            operation,
                        }, connection);

                assertSameId(
                    currentActor.administratorId,
                    administratorId,
                );

                const resources =
                    await lockResources({
                        resourceId: publicId,
                        input,
                        administratorId,
                    }, connection);

                if (
                    !resources ||
                    !resources.property ||
                    !resources.resource
                ) {
                    throw new AuthorizationError();
                }

                const { property, resource } = resources;

                assertSameId(
                    property.id,
                    resource.property_id,
                );

                if (
                    normalizePublicId(resource.public_id) !==
                    publicId
                ) {
                    throw new AuthorizationError();
                }

                assertVersion(resource, expectedVersion);

                const evidence =
                    await validateFinancialState({
                        resources,
                        input,
                        administratorId,
                    }, connection);

                if (
                    !evidence ||
                    evidence.verified !== true
                ) {
                    throw new AuthorizationError();
                }

                const intentInput =
                    await constructIntent({
                        resources,
                        evidence,
                        input,
                    }, connection);

                const target =
                    buildCommercialMutationTarget({
                        operation,
                        resourceId: publicId,
                        resourceVersion: expectedVersion,
                        input: intentInput,
                    });

                const authorization =
                    await security.authorizeResourceMutation({
                        authorizationContext,
                        administratorId,
                        operation,
                        property,
                        resource,
                        proofToken,
                        intent: target.intent,
                    }, connection);

                if (authorization !== true) {
                    throw new AuthorizationError();
                }

                const result =
                    await performMutation({
                        resources,
                        evidence,
                        intent: target.intent,
                        administratorId,
                    }, connection);

                if (
                    !result ||
                    result.committedMutation !== true
                ) {
                    throw new Error(
                        'Financial mutation did not complete.',
                    );
                }

                const audit =
                    await recordMutationAudit({
                        authorizationContext,
                        administratorId,
                        operation,
                        resourceId: publicId,
                        previousVersion: expectedVersion,
                        resources,
                        result,
                    }, connection);

                if (audit?.affectedRows !== 1) {
                    throw new Error(
                        'Financial mutation audit failed.',
                    );
                }

                return result.response;
            },
        );
    };
}

export const COMMERCIAL_MUTATION_EXECUTOR_CAPABILITIES =
    Object.freeze({
        coordinatorTransaction: true,
        freshPermissionVerification: true,
        resourceRelationshipVerification: true,
        optimisticConcurrency: true,
        financialEvidenceRequired: true,
        canonicalIntentConstruction: true,
        persistentProofRequired: true,
        proofBeforeMutation: true,
        transactionalAuditRequired: true,
        originalConnectionPreserved: true,
        explicitActivationGuard: true,
        automaticTransactionRetry: false,
        concreteFinancialCallersIntegrated: false,
        activationReady: false,
    });
