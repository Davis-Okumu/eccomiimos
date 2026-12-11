import {
    listApprovedTemplateMutations,
    listTemplateApprovalInventory,
} from './communications.template-mutation.approvals.js';

import {
    resolveTrustedCommunicationPurpose,
    isIsolatedAuthenticationTemplate,
    listTrustedCommunicationPurposes,
} from '../purposes/purpose.registry.js';

import {
    assertTemplateMutationOperation,
    assertTemplateMutationClassification,
    assertTemplateMutationServiceEnabled,
} from './communications.template-mutation.policy.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

/**
 * Delivery registration does not imply mutation permission.
 *
 * Only explicitly reviewed template identities may be added
 * to this internal registry.
 *
 * Authentication, account recovery and security notification
 * templates must never be approved through this adapter.
 */

const approvedMutationIdentities =
    listApprovedTemplateMutations();

export const TEMPLATE_MUTATION_PURPOSE_CAPABILITIES =
    Object.freeze({
        trustedPurposeResolution: true,
        authenticationIsolation: true,
        explicitMutationAllowlist: true,
        unknownPurposeDenied: true,
        requestClassificationAccepted: false,
        mutationAllowlistReviewed: false,
        unifiedApprovalRegistry: true,
        producerContractRequired: true,
    });

function denyMutation() {
    throw new AuthorizationError();
}

function resolveRegisteredIdentity({
    code,
    channel,
}) {
    if (
        typeof code !== 'string' ||
        typeof channel !== 'string' ||
        code.length === 0 ||
        channel.length === 0
    ) {
        denyMutation();
    }

    if (isIsolatedAuthenticationTemplate(code)) {
        denyMutation();
    }

    let definition;

    try {
        definition = resolveTrustedCommunicationPurpose({
            templateCode: code,
            channel,
        });
    } catch {
        denyMutation();
    }

    if (
        !definition ||
        definition.code !== code ||
        !Array.isArray(definition.channels) ||
        !definition.channels.includes(channel) ||
        (
            definition.purpose === 'authentication' ||
            definition.purpose === 'system' ||
            definition.domain === 'security'
        )
    ) {
        denyMutation();
    }

    return definition;
}

export function inspectTemplateMutationPurpose({
    code,
    channel,
    operation,
}) {
    assertTemplateMutationOperation(operation);

    const definition = resolveRegisteredIdentity({
        code,
        channel,
    });

    const approved = approvedMutationIdentities.some(
        (entry) =>
            entry.code === definition.code &&
            entry.channel === channel &&
            entry.operations.includes(operation),
    );

    return Object.freeze({
        code: definition.code,
        channel,
        purpose: definition.purpose,
        domain: definition.domain,
        registryVersion: definition.registryVersion,
        mutationApproved: approved,
    });
}

export function assertTrustedTemplateMutationPurpose({
    code,
    channel,
    operation,
}) {
    assertTemplateMutationServiceEnabled();

    const classification = inspectTemplateMutationPurpose({
        code,
        channel,
        operation,
    });

    if (
        TEMPLATE_MUTATION_PURPOSE_CAPABILITIES
            .mutationAllowlistReviewed !== true ||
        classification.mutationApproved !== true
    ) {
        denyMutation();
    }

    assertTemplateMutationClassification(
        'non-security-critical',
    );

    return classification;
}

/**
 * Internal review inventory.
 *
 * This function does not grant mutation access and must
 * not be exposed as an unauthenticated HTTP endpoint.
 */
export function listTemplateMutationPurposeReview() {
    return listTemplateApprovalInventory();
}