/**
 * Administrative communications template mutation policy.
 *
 * This module defines structural policy only.
 * It does not grant permissions, verify credentials,
 * execute SQL, record audits or activate HTTP endpoints.
 */

export const TEMPLATE_MUTATION_OPERATIONS = Object.freeze({
    CREATE: 'create',
    UPDATE: 'update',
    ACTIVATE: 'activate',
    DEACTIVATE: 'deactivate',
});

export const TEMPLATE_MUTATION_REQUIREMENTS = Object.freeze({
    administratorRequired: true,
    explicitPermissionRequired: true,
    freshPasswordRequired: true,
    freshMfaRequired: true,
    csrfBindingRequired: true,
    sessionBindingRequired: true,
    requestBindingRequired: true,
    singleUseCredentialProofRequired: true,
    transactionalAuthorizationRequired: true,
    transactionalAuditRequired: true,
    rowLockRequiredForExistingTemplate: true,
    securityClassificationRequired: true,
    securityCriticalMutationAllowed: false,
});

export const TEMPLATE_MUTATION_ACTIVATION = Object.freeze({
    serviceEnabled: false,
    httpEnabled: false,
});

const validOperations = new Set(
    Object.values(TEMPLATE_MUTATION_OPERATIONS),
);

export function assertTemplateMutationOperation(operation) {
    if (!validOperations.has(operation)) {
        throw new TypeError(
            'Unsupported template mutation operation.',
        );
    }

    return operation;
}

/**
 * The classification must originate from the trusted
 * server-side purpose registry, never from request input.
 *
 * Unknown classifications and security-critical purposes
 * are rejected until a dedicated policy is integrated.
 */
export function assertTemplateMutationClassification(
    classification,
) {
    if (classification !== 'non-security-critical') {
        throw new Error(
            'Template mutation is prohibited for this classification.',
        );
    }

    return true;
}

/**
 * Creation must not implicitly activate a template.
 */
export function assertTemplateCreationInactive(active) {
    if (active !== false) {
        throw new Error(
            'New templates must initially remain inactive.',
        );
    }

    return true;
}

/**
 * Activation changes must be explicitly requested.
 */
export function assertTemplateActivationValue(active) {
    if (typeof active !== 'boolean') {
        throw new TypeError(
            'Template activation requires a boolean value.',
        );
    }

    return active;
}

/**
 * Prevent accidental execution before the complete
 * authorization and audit integrations are installed.
 */
export function assertTemplateMutationServiceEnabled() {
    if (!TEMPLATE_MUTATION_ACTIVATION.serviceEnabled) {
        throw new Error(
            'Template mutation service is not enabled.',
        );
    }

    return true;
}

export function assertTemplateMutationHttpEnabled() {
    if (!TEMPLATE_MUTATION_ACTIVATION.httpEnabled) {
        throw new Error(
            'Template mutation HTTP endpoints are not enabled.',
        );
    }

    return true;
}