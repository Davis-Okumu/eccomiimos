import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    PERMISSION_CODES,
} from '../../constants/permissions.constants.js';

import {
    normalizeDatabaseId,
    normalizePublicId,
} from './commercial.policy.js';

import {
    COMMERCIAL_OPERATIONS as OP,
    createCommercialPermissionRegistry,
} from './commercial.permissions.js';

import {
    createCommercialAuthorization,
} from './commercial.authorization.js';

const PAYMENT_READ = 'payments.read';
const PAYMENT_UPDATE = 'payments.update';
const PAYMENT_APPROVE = 'payments.approve';
const SALE_APPROVE = 'property-sales.approve';

const registered = new Set(PERMISSION_CODES);

for (const permission of [
    PAYMENT_READ,
    PAYMENT_UPDATE,
    PAYMENT_APPROVE,
    SALE_APPROVE,
]) {
    if (!registered.has(permission)) {
        throw new TypeError(
            `Commercial permission not registered: ${permission}`,
        );
    }
}

const financialPermissions = Object.freeze({
    [OP.CLEARANCE_APPROVE]: Object.freeze([
        PAYMENT_READ,
        PAYMENT_APPROVE,
        SALE_APPROVE,
    ]),

    [OP.CLEARANCE_REVOKE]: Object.freeze([
        PAYMENT_READ,
        PAYMENT_APPROVE,
        SALE_APPROVE,
    ]),

    [OP.EVIDENCE_SOURCE_REGISTER]: Object.freeze([
        PAYMENT_READ,
        PAYMENT_APPROVE,
        SALE_APPROVE,
    ]),

    [OP.EVIDENCE_SOURCE_VERIFY]: Object.freeze([
        PAYMENT_READ,
        PAYMENT_APPROVE,
        SALE_APPROVE,
    ]),

    [OP.EVIDENCE_SOURCE_REVOKE]: Object.freeze([
        PAYMENT_READ,
        PAYMENT_APPROVE,
        SALE_APPROVE,
    ]),

    [OP.RESERVATION_CONFIRM]: Object.freeze([
        PAYMENT_READ,
        PAYMENT_APPROVE,
    ]),

    [OP.RESERVATION_RELEASE]: Object.freeze([
        PAYMENT_READ,
        PAYMENT_APPROVE,
        SALE_APPROVE,
    ]),

    [OP.SALE_CREATE]: Object.freeze([
        PAYMENT_READ,
        PAYMENT_APPROVE,
        SALE_APPROVE,
    ]),

    [OP.SALE_COMPLETE]: Object.freeze([
        PAYMENT_READ,
        PAYMENT_APPROVE,
        SALE_APPROVE,
    ]),

    [OP.SALE_CANCEL]: Object.freeze([
        PAYMENT_READ,
        PAYMENT_APPROVE,
        SALE_APPROVE,
    ]),

    [OP.DEPOSIT_READ]: Object.freeze([
        PAYMENT_READ,
    ]),

    [OP.DEPOSIT_ALLOCATE]: Object.freeze([
        PAYMENT_READ,
        PAYMENT_UPDATE,
        PAYMENT_APPROVE,
    ]),

    [OP.DEPOSIT_TRANSFER]: Object.freeze([
        PAYMENT_READ,
        PAYMENT_UPDATE,
        PAYMENT_APPROVE,
    ]),

    [OP.INSTALLMENT_READ]: Object.freeze([
        PAYMENT_READ,
    ]),

    [OP.INSTALLMENT_ALLOCATE]: Object.freeze([
        PAYMENT_READ,
        PAYMENT_UPDATE,
        PAYMENT_APPROVE,
    ]),

    [OP.ALLOCATION_REVERSE]: Object.freeze([
        PAYMENT_READ,
        PAYMENT_UPDATE,
        PAYMENT_APPROVE,
    ]),
});

export const COMMERCIAL_FINANCIAL_PERMISSIONS =
    financialPermissions;

const registry = createCommercialPermissionRegistry({
    financialPermissions,
});

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function'
    ) {
        throw new TypeError(
            'Originating transaction required.',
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

function assertPropertyRelationship(property, resource) {
    if (!property || !resource) {
        throw new AuthorizationError();
    }

    assertSameId(
        property.id,
        resource.property_id,
    );
}

export function createCommercialSecurity({
    verifyAndConsumeSensitiveProof,
} = {}) {
    if (
        typeof verifyAndConsumeSensitiveProof !== 'function'
    ) {
        throw new TypeError(
            'Transactional sensitive proof verifier required.',
        );
    }

    const authorization = createCommercialAuthorization({
        financialPermissions,

        async assertSensitiveOperationProof(
            input,
            connection,
        ) {
            requireTransaction(connection);

            if (
                !registry.isHighRiskOperation(
                    input.operation,
                )
            ) {
                throw new AuthorizationError();
            }

            const verified =
                await verifyAndConsumeSensitiveProof(
                    Object.freeze({
                        authorizationContext:
                            input.authorizationContext,

                        administratorId:
                            normalizeDatabaseId(
                                input.administratorId,
                            ),

                        auditContext:
                            input.auditContext,

                        operation:
                            input.operation,

                        resourceId:
                            normalizePublicId(
                                input.resourceId,
                            ),

                        resourceVersion:
                            normalizeDatabaseId(
                                input.resourceVersion,
                            ),

                        proofToken:
                            input.proofToken,

                        intent:
                            input.intent,
                    }),
                    connection,
                );

            if (verified !== true) {
                throw new AuthorizationError();
            }

            return true;
        },
    });

    function createAdministratorAuthorizer(operation) {
        const requirements =
            registry.getRequiredPermissions(operation);

        return async function authorize(
            context,
            permission,
            { requiredScope = 'all' } = {},
        ) {
            if (
                requiredScope !== 'all' ||
                !requirements.includes(permission)
            ) {
                throw new AuthorizationError();
            }

            return authorization
                .authorizeAdministratorOperation(
                    context,
                    operation,
                );
        };
    }

    async function authorizeResourceMutation({
        authorizationContext,
        administratorId,
        operation,
        property,
        resource,
        proofToken,
        intent,
    }, connection) {
        requireTransaction(connection);

        assertPropertyRelationship(
            property,
            resource,
        );

        return authorization.assertAuthorizedMutation({
            authorizationContext,
            administratorId,
            operation,
            resourceId: resource.public_id,
            resourceVersion: resource.row_version,
            proofToken,
            intent,
        }, connection);
    }

    async function assertDepositMutationAuthorization(
        input,
        connection,
    ) {
        const operations = {
            allocate: OP.DEPOSIT_ALLOCATE,
            confirm: OP.RESERVATION_CONFIRM,
        };

        if (!Object.hasOwn(operations, input.operation)) {
            throw new AuthorizationError();
        }

        return authorizeResourceMutation({
            authorizationContext:
                input.authorizationContext,

            administratorId:
                input.administratorId,

            operation:
                operations[input.operation],

            property:
                input.property,

            resource:
                input.reservation,

            proofToken:
                input.proofToken,

            intent:
                input.intent,
        }, connection);
    }

    async function assertReversalAuthorization(
        input,
        connection,
    ) {
        if (input.operation !== 'reverse_allocation') {
            throw new AuthorizationError();
        }

        return authorizeResourceMutation({
            authorizationContext:
                input.authorizationContext,

            administratorId:
                input.administratorId,

            operation:
                OP.ALLOCATION_REVERSE,

            property:
                input.property,

            resource:
                input.sale,

            proofToken:
                input.proofToken,

            intent:
                input.intent,
        }, connection);
    }

    return Object.freeze({
        getAdministratorContext:
            authorization.getAdministratorContext,

        getClientContext:
            authorization.getClientContext,

        authorizeClient:
            authorization.authorizeClient,

        authorizeAdministratorOperation:
            authorization.authorizeAdministratorOperation,

        resolveTrustedAdministratorAuthentication:
            authorization.resolveTrustedAdministratorAuthentication,

        createAdministratorSecurity:
            authorization.createAdministratorSecurity,

        createClientSecurity:
            authorization.createClientSecurity,

        assertClientOwnership:
            authorization.assertClientOwnership,

        assertFinalizationAuthorization:
            authorization.assertFinalizationAuthorization,

        createAdministratorAuthorizer,
        authorizeResourceMutation,
        assertDepositMutationAuthorization,
        assertReversalAuthorization,
    });
}

export const COMMERCIAL_SECURITY_CAPABILITIES =
    Object.freeze({
        concreteFinancialPermissions: true,
        independentPaymentApproval: true,
        explicitOperationAuthorization: true,
        transactionBoundProofContract: true,
        explicitProofTokenForwarding: true,
        mutationIntentForwarding: true,
        resourceRelationshipValidation: true,
        depositMutationAuthorization: true,
        reversalAuthorization: true,
        finalizationAuthorization: true,
        implicitProofApproval: false,
        activationReady: false,
    });
