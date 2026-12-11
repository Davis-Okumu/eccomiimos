import {
    listApprovedTemplateMutations,
    findApprovedTemplateMutation,
    listTemplateApprovalInventory,
    TEMPLATE_APPROVAL_CAPABILITIES,
} from './communications.template-mutation.approvals.js';

import {
    TEMPLATE_MUTATION_CREDENTIAL_POLICY,
} from './communications.template-mutation.credentials.js';

import {
    TEMPLATE_MUTATION_AUDIT_CAPABILITIES,
} from './communications.template-mutation.audit.js';

import {
    TEMPLATE_MUTATION_SERVICE_CAPABILITIES,
} from './communications.template-mutation.contract.js';

import {
    TEMPLATE_MUTATION_COMPLETION_CAPABILITIES,
} from './communications.template-mutation.completion.js';

import {
    TEMPLATE_MUTATION_CONTENT_CAPABILITIES,
} from './communications.template-mutation.content.js';

import {
    TEMPLATE_MUTATION_ACTIVATION,
} from './communications.template-mutation.policy.js';

export const TEMPLATE_READINESS_VERSION = 1;

export const TEMPLATE_READINESS_STATUS =
    Object.freeze({
        BLOCKED: 'blocked',
        PREPARED: 'prepared',
        AVAILABLE: 'available',
    });

const OPERATIONS = Object.freeze([
    'create',
    'update',
    'activate',
    'deactivate',
]);

const BLOCKERS = Object.freeze({
    APPROVAL_REGISTRY:
        'approval_registry_incomplete',

    PRODUCER_APPROVAL:
        'producer_approval_required',

    CREDENTIAL_REGISTRATION:
        'credential_registration_incomplete',

    TRANSACTION_COORDINATOR:
        'transaction_coordinator_incomplete',

    COMPLETION_COORDINATOR:
        'completion_coordinator_incomplete',

    CONTENT_POLICY:
        'content_policy_incomplete',

    CONTENT_REVIEW:
        'content_review_incomplete',

    AUDIT_POLICY:
        'audit_policy_incomplete',

    AUDIT_ADAPTER:
        'audit_adapter_incomplete',

    SERVICE_READINESS:
        'service_readiness_incomplete',

    SERVICE_DISABLED:
        'service_disabled',

    HTTP_DISABLED:
        'http_disabled',

    RUNTIME_VERIFICATION:
        'runtime_verification_pending',

    IDENTITY_APPROVAL:
        'template_identity_not_approved',

    OPERATION_APPROVAL:
        'template_operation_not_approved',
});

function addBlocker(
    blockers,
    condition,
    code,
) {
    if (
        condition !== true &&
        !blockers.includes(code)
    ) {
        blockers.push(code);
    }
}

function freezeList(values) {
    return Object.freeze([...values]);
}

function assertOperation(operation) {
    if (!OPERATIONS.includes(operation)) {
        throw new TypeError(
            'Invalid template mutation operation.',
        );
    }
}

function assertIdentity(value, field) {
    if (
        typeof value !== 'string' ||
        value.length === 0 ||
        value.length > 256 ||
        value !== value.trim() ||
        /[\u0000-\u001f\u007f]/.test(value)
    ) {
        throw new TypeError(
            `Invalid template ${field}.`,
        );
    }

    return value;
}

function inspectStructuralBlockers() {
    const blockers = [];

    addBlocker(
        blockers,
        TEMPLATE_APPROVAL_CAPABILITIES
            .unifiedApprovalRegistry,
        BLOCKERS.APPROVAL_REGISTRY,
    );

    addBlocker(
        blockers,
        TEMPLATE_MUTATION_CREDENTIAL_POLICY
            .permissionRegistrationComplete,
        BLOCKERS.CREDENTIAL_REGISTRATION,
    );

    addBlocker(
        blockers,
        TEMPLATE_MUTATION_SERVICE_CAPABILITIES
            .transactionCoordinatorConnected,
        BLOCKERS.TRANSACTION_COORDINATOR,
    );

    addBlocker(
        blockers,
        TEMPLATE_MUTATION_COMPLETION_CAPABILITIES
            .coordinatorIntegrationComplete,
        BLOCKERS.COMPLETION_COORDINATOR,
    );

    addBlocker(
        blockers,
        TEMPLATE_MUTATION_SERVICE_CAPABILITIES
            .contentPolicyConnected,
        BLOCKERS.CONTENT_POLICY,
    );

    addBlocker(
        blockers,
        TEMPLATE_MUTATION_AUDIT_CAPABILITIES
            .auditPolicyReconciled,
        BLOCKERS.AUDIT_POLICY,
    );

    addBlocker(
        blockers,
        TEMPLATE_MUTATION_SERVICE_CAPABILITIES
            .auditAdapterConnected,
        BLOCKERS.AUDIT_ADAPTER,
    );

    return freezeList(blockers);
}

export function inspectTemplateMutationReadiness() {
    const approvals =
        listApprovedTemplateMutations();

    const inventory =
        listTemplateApprovalInventory();

    const structuralBlockers =
        inspectStructuralBlockers();

    const serviceBlockers = [
        ...structuralBlockers,
    ];

    addBlocker(
        serviceBlockers,
        approvals.length > 0,
        BLOCKERS.PRODUCER_APPROVAL,
    );

    addBlocker(
        serviceBlockers,
        TEMPLATE_MUTATION_CONTENT_CAPABILITIES
            .variableContractsReviewed === true &&
        TEMPLATE_MUTATION_CONTENT_CAPABILITIES
            .contentActivationReady === true,
        BLOCKERS.CONTENT_REVIEW,
    );

    addBlocker(
        serviceBlockers,
        TEMPLATE_MUTATION_SERVICE_CAPABILITIES
            .serviceReady,
        BLOCKERS.SERVICE_READINESS,
    );

    addBlocker(
        serviceBlockers,
        TEMPLATE_MUTATION_ACTIVATION
            .serviceEnabled,
        BLOCKERS.SERVICE_DISABLED,
    );

    const runtimeVerified =
        TEMPLATE_MUTATION_COMPLETION_CAPABILITIES
            .runtimeVerified === true &&
        TEMPLATE_MUTATION_AUDIT_CAPABILITIES
            .runtimeVerified === true &&
        TEMPLATE_APPROVAL_CAPABILITIES
            .runtimeVerified === true;

    addBlocker(
        serviceBlockers,
        runtimeVerified,
        BLOCKERS.RUNTIME_VERIFICATION,
    );

    const httpBlockers = [
        ...serviceBlockers,
    ];

    addBlocker(
        httpBlockers,
        TEMPLATE_MUTATION_ACTIVATION
            .httpEnabled,
        BLOCKERS.HTTP_DISABLED,
    );

    const structuralReady =
        structuralBlockers.length === 0;

    const serviceReady =
        serviceBlockers.length === 0;

    const httpReady =
        httpBlockers.length === 0;

    const status = httpReady
        ? TEMPLATE_READINESS_STATUS.AVAILABLE
        : structuralReady
            ? TEMPLATE_READINESS_STATUS.PREPARED
            : TEMPLATE_READINESS_STATUS.BLOCKED;

    return Object.freeze({
        version: TEMPLATE_READINESS_VERSION,
        status,
        structuralReady,
        serviceReady,
        httpReady,
        runtimeVerified,
        inventory: Object.freeze({
            registeredIdentities:
                inventory.length,

            approvedIdentities:
                approvals.length,

            protectedIdentities:
                inventory.filter(
                    (entry) =>
                        entry.status === 'protected',
                ).length,

            pendingIdentities:
                inventory.filter(
                    (entry) =>
                        entry.status ===
                            'producer_contract_pending',
                ).length,
        }),
        structuralBlockers,
        serviceBlockers:
            freezeList(serviceBlockers),

        httpBlockers:
            freezeList(httpBlockers),

        deliveryAuthorized: false,
    });
}

export function inspectTemplateOperationReadiness({
    code,
    channel,
    operation,
} = {}) {
    assertIdentity(code, 'code');
    assertIdentity(channel, 'channel');
    assertOperation(operation);

    const readiness =
        inspectTemplateMutationReadiness();

    const identityApproval =
        findApprovedTemplateMutation({
            code,
            channel,
        });

    const operationApproval =
        findApprovedTemplateMutation({
            code,
            channel,
            operation,
        });

    const blockers = [
        ...readiness.serviceBlockers,
    ];

    addBlocker(
        blockers,
        identityApproval !== null,
        BLOCKERS.IDENTITY_APPROVAL,
    );

    addBlocker(
        blockers,
        operationApproval !== null,
        BLOCKERS.OPERATION_APPROVAL,
    );

    return Object.freeze({
        code,
        channel,
        operation,
        identityApproved:
            identityApproval !== null,

        operationApproved:
            operationApproval !== null,

        serviceReady:
            blockers.length === 0,

        httpReady:
            blockers.length === 0 &&
            readiness.httpReady,

        blockers: freezeList(blockers),

        deliveryAuthorized: false,
    });
}

export const TEMPLATE_READINESS_CAPABILITIES =
    Object.freeze({
        centralizedReadinessEvaluation: true,
        structuralReadinessSeparated: true,
        producerReadinessSeparated: true,
        serviceReadinessSeparated: true,
        httpReadinessSeparated: true,
        operationSpecificReadiness: true,
        runtimeVerificationRequired: true,
        immutableReadinessResults: true,
        activationStateMutationAllowed: false,
        requestSuppliedApprovalAllowed: false,
        deliveryAuthorized: false,
    });