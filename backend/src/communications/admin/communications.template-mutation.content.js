import {
    listApprovedTemplateMutations,
} from './communications.template-mutation.approvals.js';

import {
    normalizeCommunicationTemplate,
} from '../templates/template.policy.js';

import {
    assertTemplateMutationOperation,
    assertTemplateMutationServiceEnabled,
} from './communications.template-mutation.policy.js';

import {
    assertTrustedTemplateMutationPurpose,
} from './communications.template-mutation.purpose.js';

export const TEMPLATE_MUTATION_CONTENT_CAPABILITIES =
    Object.freeze({
        canonicalTemplatePolicy: true,
        channelSpecificValidation: true,
        placeholderSyntaxValidation: true,
        normalizationConsistencyRequired: true,
        explicitVariableContractRequired: true,
        variableContractsReviewed: false,
        unifiedApprovalRegistry: true,
        exactProducerVariableSetRequired: true,
        contentActivationReady: false,
    });

/**
 * Each approved template must have an independently
 * reviewed variable contract.
 *
 * Existing template content is not itself authoritative
 * evidence of the variables supplied by domain producers.
 */
const VARIABLE_CONTRACTS =
    listApprovedTemplateMutations();

function resolveVariableContract(identity) {
    const contract = VARIABLE_CONTRACTS.find(
        (entry) =>
            entry.code === identity.code &&
            entry.channel === identity.channel,
    );

    if (!contract) {
        throw new Error(
            'Template variable contract is unavailable.',
        );
    }

    return contract;
}

function assertVariableContract(
    actualVariables,
    contract,
) {
    if (
        !Array.isArray(actualVariables) ||
        !Array.isArray(contract.requiredVariables) ||
        !Array.isArray(contract.allowedVariables)
    ) {
        throw new TypeError(
            'Invalid template variable contract.',
        );
    }

    const actual = new Set(actualVariables);
    const allowed = new Set(contract.allowedVariables);

    if (
        actual.size !== actualVariables.length ||
        actual.size !==
            contract.requiredVariables.length ||
        actual.size !== allowed.size
    ) {
        throw new TypeError(
            'Exact producer variable set required.',
        );
    }

    for (const name of actual) {
        if (!allowed.has(name)) {
            throw new TypeError(
                'Unsupported template variable.',
            );
        }
    }

    for (const name of contract.requiredVariables) {
        if (!actual.has(name)) {
            throw new TypeError(
                'Required template variable is missing.',
            );
        }
    }
}

export function validateTemplateMutationContent({
    operation,
    identity,
    classification,
    subjectTemplate,
    bodyTemplate,
    active,
}) {
    assertTemplateMutationServiceEnabled();
    assertTemplateMutationOperation(operation);

    if (
        !identity ||
        typeof active !== 'boolean'
    ) {
        throw new TypeError(
            'Invalid template mutation content.',
        );
    }

    const trusted =
        assertTrustedTemplateMutationPurpose({
            code: identity.code,
            channel: identity.channel,
            operation,
        });

    if (
        !classification ||
        classification.code !== trusted.code ||
        classification.channel !== trusted.channel ||
        classification.purpose !== trusted.purpose ||
        classification.domain !== trusted.domain ||
        classification.registryVersion !==
            trusted.registryVersion ||
        classification.mutationApproved !== true
    ) {
        throw new Error(
            'Template purpose classification mismatch.',
        );
    }

    if (operation === 'create' && active !== false) {
        throw new TypeError(
            'New templates must remain inactive.',
        );
    }

    const normalized =
        normalizeCommunicationTemplate({
            code: identity.code,
            channel: identity.channel,
            locale: identity.locale,
            subjectTemplate,
            bodyTemplate,
            isActive: active,
        });

    /**
     * The service currently persists the supplied content.
     * Reject normalization differences instead of validating
     * one value and persisting another.
     */
    if (
        normalized.code !== identity.code ||
        normalized.channel !== identity.channel ||
        normalized.locale !== identity.locale ||
        normalized.subjectTemplate !== subjectTemplate ||
        normalized.bodyTemplate !== bodyTemplate ||
        normalized.isActive !== active
    ) {
        throw new TypeError(
            'Template content must be canonical.',
        );
    }

    if (
        TEMPLATE_MUTATION_CONTENT_CAPABILITIES
            .variableContractsReviewed !== true ||
        TEMPLATE_MUTATION_CONTENT_CAPABILITIES
            .contentActivationReady !== true
    ) {
        throw new Error(
            'Template content approval is not ready.',
        );
    }

    const contract =
        resolveVariableContract(identity);

    assertVariableContract(
        normalized.requiredVariables,
        contract,
    );

    return normalized;
}

export function listTemplateMutationVariableContracts() {
    return Object.freeze(
        VARIABLE_CONTRACTS.map(
            (entry) => Object.freeze({
                code: entry.code,
                channel: entry.channel,
                requiredVariables: Object.freeze([
                    ...entry.requiredVariables,
                ]),
                allowedVariables: Object.freeze([
                    ...entry.allowedVariables,
                ]),
            }),
        ),
    );
}
