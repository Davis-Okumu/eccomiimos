import {
    recordTemplateCredentialVerification,
    recordTemplateCredentialConsumption,
} from './communications.template-mutation.completion.js';

import {
    verifyAccessControlCredentials,
    assertAccessControlCredentialProof,
    consumeAccessControlCredentialProof,
} from '../../modules/roles/access-control.reauthentication.js';

import {
    assertTemplateMutationOperation,
    assertTemplateMutationServiceEnabled,
} from './communications.template-mutation.policy.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

/**
 * Administrative template mutation credential adapter.
 *
 * The access-control coordinator must supply an authentic,
 * active transaction context. Request data must never be
 * used to construct or substitute that context.
 *
 * Credential failure results must be returned to the
 * transaction owner so persistent failure accounting
 * can be committed before an HTTP error is raised.
 */

export const TEMPLATE_MUTATION_PERMISSION_REQUIREMENTS =
    Object.freeze({
        create: 'communication_templates.create',
        update: 'communication_templates.update',
        activate: 'communication_templates.activate',
        deactivate: 'communication_templates.deactivate',
    });

export const TEMPLATE_MUTATION_CREDENTIAL_POLICY =
    Object.freeze({
        currentPasswordRequired: true,
        freshTotpRequired: true,
        recoveryCodeAllowed: false,
        singleUseProofRequired: true,
        permissionRegistrationComplete: true,
    });

const pendingProofs = new WeakMap();

export function getTemplateMutationPermission(operation) {
    assertTemplateMutationOperation(operation);

    if (
        !Object.hasOwn(
            TEMPLATE_MUTATION_PERMISSION_REQUIREMENTS,
            operation,
        )
    ) {
        throw new AuthorizationError();
    }

    return TEMPLATE_MUTATION_PERMISSION_REQUIREMENTS[operation];
}

function assertCredentialIntegrationEnabled() {
    assertTemplateMutationServiceEnabled();

    if (
        TEMPLATE_MUTATION_CREDENTIAL_POLICY
            .permissionRegistrationComplete !== true
    ) {
        throw new AuthorizationError();
    }
}

/**
 * The scope is constructed by trusted application code.
 * The final coordinator must register and authorize
 * this exact scope before credential verification.
 */
export function createTemplateMutationTargetScope({
    operation,
    target,
}) {
    assertTemplateMutationOperation(operation);

    if (
        typeof target !== 'string' ||
        target.length === 0 ||
        target.length > 512 ||
        /[\u0000-\u001f\u007f]/u.test(target)
    ) {
        throw new AuthorizationError();
    }

    return `communication_templates:${operation}:${target}`;
}

function assertExpectedScope(context, expectedScope) {
    if (
        !context ||
        typeof context !== 'object' ||
        typeof expectedScope !== 'string' ||
        context.targetScope !== expectedScope
    ) {
        throw new AuthorizationError();
    }
}

export async function verifyTemplateMutationCredentials({
    context,
    operation,
    target,
    auth,
    credentials,
}) {
    assertCredentialIntegrationEnabled();

    const permission = getTemplateMutationPermission(operation);

    const expectedScope = createTemplateMutationTargetScope({
        operation,
        target,
    });

    assertExpectedScope(context, expectedScope);

    if (pendingProofs.has(context)) {
        throw new AuthorizationError();
    }

    const result = await verifyAccessControlCredentials(
        context,
        {
            auth,
            currentPassword: credentials?.currentPassword,
            code: credentials?.code,
        },
    );

    if (result?.verified !== true) {
        recordTemplateCredentialVerification(
            context,
            { verified: false },
        );
        // Do not throw here: the transaction owner must
        // preserve persistent credential failure records.
        return Object.freeze({
            verified: false,
            reason:
                result?.reason === 'REAUTHENTICATION_RATE_LIMITED'
                    ? 'REAUTHENTICATION_RATE_LIMITED'
                    : 'INVALID_REAUTHENTICATION',
            retryAfter: result?.retryAfter,
        });
    }

    assertAccessControlCredentialProof(
        context,
        result.proof,
    );

    pendingProofs.set(
        context,
        Object.freeze({
            operation,
            target,
            permission,
            expectedScope,
            proof: result.proof,
        }),
    );

    recordTemplateCredentialVerification(
        context,
        { verified: true },
    );

    // Never return the underlying proof to HTTP callers.
    return Object.freeze({
        verified: true,
    });
}

export function consumeTemplateMutationCredentials({
    context,
    operation,
    target,
}) {
    assertCredentialIntegrationEnabled();

    const expectedScope = createTemplateMutationTargetScope({
        operation,
        target,
    });

    assertExpectedScope(context, expectedScope);

    const pending = pendingProofs.get(context);

    if (
        !pending ||
        pending.operation !== operation ||
        pending.target !== target ||
        pending.expectedScope !== expectedScope ||
        pending.permission !==
            getTemplateMutationPermission(operation)
    ) {
        throw new AuthorizationError();
    }

    assertAccessControlCredentialProof(
        context,
        pending.proof,
    );

    consumeAccessControlCredentialProof(
        context,
        pending.proof,
    );

    pendingProofs.delete(context);

    recordTemplateCredentialConsumption(context);

    return true;
}
