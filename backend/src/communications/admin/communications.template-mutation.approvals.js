import {
    resolveTrustedCommunicationPurpose,
    isIsolatedAuthenticationTemplate,
    listTrustedCommunicationPurposes,
} from '../purposes/purpose.registry.js';

const OPERATIONS = Object.freeze([
    'create',
    'update',
    'activate',
    'deactivate',
]);

const VARIABLE_PATTERN =
    /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

const PROTECTED_CODES = Object.freeze([
    'admin_security_alert',
    'quotation_available',
    'contract_available',
    'invoice_available',
    'payment_received',
    'document_available',
]);

const PROTECTED_DOMAINS = Object.freeze([
    'authentication',
    'security',
    'account_recovery',
    'payments',
    'invoices',
    'contracts',
    'quotations',
    'documents',
]);

const PROTECTED_PURPOSES = Object.freeze([
    'authentication',
    'system',
]);

const REVIEWABLE_IDENTITIES = Object.freeze([
    'newsletter_campaign:email',
    'client_welcome:email',
    'enquiry_received:email',
    'enquiry_received:sms',
    'appointment_confirmed:email',
    'appointment_confirmed:sms',
    'appointment_reminder:email',
    'appointment_reminder:sms',
    'project_updated:email',
    'milestone_completed:email',
    'admin_new_enquiry:email',
]);

/**
 * Registry entries require an independently reviewed
 * producer contract.
 *
 * Reviewable identities are NOT approved identities.
 * Do not infer variables from existing template content.
 *
 * Future approvals must be explicit, versioned and
 * reviewed together with the corresponding producer.
 */
const APPROVAL_DEFINITIONS = Object.freeze([]);

function identityKey(code, channel) {
    return `${code}:${channel}`;
}

function assertString(value, name) {
    if (
        typeof value !== 'string' ||
        value.length === 0 ||
        value.length > 256 ||
        value !== value.trim() ||
        /[\u0000-\u001f\u007f]/.test(value)
    ) {
        throw new TypeError(
            `Invalid template approval ${name}.`,
        );
    }

    return value;
}

function normalizeUniqueList(
    values,
    predicate,
    name,
) {
    if (!Array.isArray(values)) {
        throw new TypeError(
            `Invalid template approval ${name}.`,
        );
    }

    const unique = new Set();

    for (const value of values) {
        if (
            !predicate(value) ||
            unique.has(value)
        ) {
            throw new TypeError(
                `Invalid or duplicate ${name}.`,
            );
        }

        unique.add(value);
    }

    return Object.freeze([...unique]);
}

function isProtectedDefinition(definition) {
    return (
        isIsolatedAuthenticationTemplate(
            definition.code,
        ) ||
        PROTECTED_CODES.includes(
            definition.code,
        ) ||
        PROTECTED_DOMAINS.includes(
            definition.domain,
        ) ||
        PROTECTED_PURPOSES.includes(
            definition.purpose,
        )
    );
}

function isReviewableIdentity(code, channel) {
    return REVIEWABLE_IDENTITIES.includes(
        identityKey(code, channel),
    );
}

function normalizeApproval(entry) {
    if (
        !entry ||
        typeof entry !== 'object' ||
        Array.isArray(entry)
    ) {
        throw new TypeError(
            'Invalid template approval definition.',
        );
    }

    const allowedFields = Object.freeze([
        'code',
        'channel',
        'purpose',
        'domain',
        'registryVersion',
        'producerContractVersion',
        'classification',
        'operations',
        'requiredVariables',
        'allowedVariables',
    ]);

    for (const field of Object.keys(entry)) {
        if (!allowedFields.includes(field)) {
            throw new TypeError(
                'Unknown template approval field.',
            );
        }
    }

    const code = assertString(
        entry.code,
        'code',
    );

    const channel = assertString(
        entry.channel,
        'channel',
    );

    const definition =
        resolveTrustedCommunicationPurpose({
            templateCode: code,
            channel,
        });

    if (
        definition.code !== code ||
        !definition.channels.includes(channel) ||
        isProtectedDefinition(definition) ||
        !isReviewableIdentity(code, channel)
    ) {
        throw new Error(
            'Protected or unsupported template approval.',
        );
    }

    if (
        entry.classification !==
            'non-security-critical' ||
        entry.purpose !== definition.purpose ||
        entry.domain !== definition.domain ||
        entry.registryVersion !==
            definition.registryVersion
    ) {
        throw new Error(
            'Template approval classification mismatch.',
        );
    }

    const operations = normalizeUniqueList(
        entry.operations,
        (operation) =>
            OPERATIONS.includes(operation),
        'operations',
    );

    if (operations.length === 0) {
        throw new TypeError(
            'Template approval requires operations.',
        );
    }

    const requiredVariables =
        normalizeUniqueList(
            entry.requiredVariables,
            (name) =>
                typeof name === 'string' &&
                VARIABLE_PATTERN.test(name),
            'required variables',
        );

    const allowedVariables =
        normalizeUniqueList(
            entry.allowedVariables,
            (name) =>
                typeof name === 'string' &&
                VARIABLE_PATTERN.test(name),
            'allowed variables',
        );

    /**
     * Current renderer rejects unexpected variables.
     *
     * Until a producer-specific optional-variable
     * projection contract exists, require an exact set.
     */
    if (
        requiredVariables.length !==
            allowedVariables.length ||
        requiredVariables.some(
            (name) =>
                !allowedVariables.includes(name),
        )
    ) {
        throw new Error(
            'Exact producer variable contract required.',
        );
    }

    const producerContractVersion =
        assertString(
            entry.producerContractVersion,
            'producer contract version',
        );

    return Object.freeze({
        code,
        channel,
        purpose: definition.purpose,
        domain: definition.domain,
        registryVersion:
            definition.registryVersion,
        producerContractVersion,
        classification:
            'non-security-critical',
        operations,
        requiredVariables,
        allowedVariables,
    });
}

const registry = new Map();

for (const entry of APPROVAL_DEFINITIONS) {
    const approval = normalizeApproval(entry);

    const key = identityKey(
        approval.code,
        approval.channel,
    );

    if (registry.has(key)) {
        throw new Error(
            'Duplicate template mutation approval.',
        );
    }

    registry.set(key, approval);
}

export function listApprovedTemplateMutations() {
    return Object.freeze([
        ...registry.values(),
    ]);
}

export function findApprovedTemplateMutation({
    code,
    channel,
    operation,
} = {}) {
    if (
        typeof code !== 'string' ||
        typeof channel !== 'string'
    ) {
        return null;
    }

    const approval = registry.get(
        identityKey(code, channel),
    );

    if (!approval) {
        return null;
    }

    if (
        operation !== undefined &&
        !approval.operations.includes(operation)
    ) {
        return null;
    }

    return approval;
}

export function inspectTemplateApprovalStatus({
    code,
    channel,
}) {
    if (isIsolatedAuthenticationTemplate(code)) {
        return Object.freeze({
            code,
            channel,
            status: 'protected',
            mutationApproved: false,
        });
    }

    const definition =
        resolveTrustedCommunicationPurpose({
            templateCode: code,
            channel,
        });

    const protectedIdentity =
        isProtectedDefinition(definition);

    const approval =
        findApprovedTemplateMutation({
            code,
            channel,
        });

    let status = 'unsupported';

    if (protectedIdentity) {
        status = 'protected';
    } else if (approval) {
        status = 'approved';
    } else if (
        isReviewableIdentity(code, channel)
    ) {
        status = 'producer_contract_pending';
    }

    return Object.freeze({
        code,
        channel,
        purpose: definition.purpose,
        domain: definition.domain,
        registryVersion:
            definition.registryVersion,
        status,
        mutationApproved:
            !protectedIdentity &&
            approval !== null,
        operations:
            approval?.operations ??
            Object.freeze([]),
        producerContractVersion:
            approval?.producerContractVersion ??
            null,
    });
}

export function listTemplateApprovalInventory() {
    const entries = [];

    for (
        const definition of
        listTrustedCommunicationPurposes()
    ) {
        for (const channel of definition.channels) {
            entries.push(
                inspectTemplateApprovalStatus({
                    code: definition.code,
                    channel,
                }),
            );
        }
    }

    return Object.freeze(entries);
}

export const TEMPLATE_APPROVAL_CAPABILITIES =
    Object.freeze({
        unifiedApprovalRegistry: true,
        immutableApprovalDefinitions: true,
        explicitIdentityReviewRequired: true,
        protectedPurposeIsolation: true,
        protectedDomainIsolation: true,
        producerContractVersionRequired: true,
        exactVariableSetRequired: true,
        duplicateApprovalRejected: true,
        requestSuppliedApprovalAllowed: false,
        dynamicApprovalRegistrationAllowed: false,
        approvedIdentityCount: registry.size,
        runtimeVerified: false,
        deliveryAuthorized: false,
    });