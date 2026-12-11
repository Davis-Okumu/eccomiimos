import {
    inspectTemplateMutationReadiness,
} from './communications.template-mutation.readiness.js';

import {
    withCommunicationsTemplateMutationTransaction,
    getAccessControlConnection,
} from '../../modules/roles/access-control.transaction.js';

import {
    createTemplateMutationService,
} from './communications.template-mutation.service.js';

import {
    validateTemplateMutationContent,
} from './communications.template-mutation.content.js';

import {
    recordTemplateMutationAudit,
} from './communications.template-mutation.audit.js';

import {
    assertTemplateMutationDependencies,
    assertTemplateMutationIntegrationReady,
} from './communications.template-mutation.contract.js';

import {
    assertTemplateMutationServiceEnabled,
} from './communications.template-mutation.policy.js';

export const TEMPLATE_MUTATION_COMPOSITION_CAPABILITIES =
    Object.freeze({
        contentAdapterConnected: true,
        auditAdapterConnected: true,
        concreteCoordinatorConnected: true,
        coordinatorOwnsTransaction: true,
        syntheticContextsAllowed: false,
        requestControlledDependenciesAllowed: false,
        duplicateCredentialVerificationAllowed: false,
        credentialFailurePersistenceRequired: true,
        centralizedReadinessConnected: true,
        serviceActivationReady: false,
        deliveryAuthorized: false,
    });

const dependencies =
    assertTemplateMutationDependencies({
        runTransaction:
            withCommunicationsTemplateMutationTransaction,

        getTransactionConnection:
            getAccessControlConnection,

        validateTemplateContent:
            validateTemplateMutationContent,

        recordMutationAudit:
            recordTemplateMutationAudit,
    });

export function getComposedTemplateMutationService() {
    const readiness = inspectTemplateMutationReadiness();

    if (readiness.serviceReady !== true) {
        throw new Error(
            'Template mutation service readiness is incomplete.',
        );
    }

    assertTemplateMutationServiceEnabled();
    assertTemplateMutationIntegrationReady();

    if (
        TEMPLATE_MUTATION_COMPOSITION_CAPABILITIES
            .serviceActivationReady !== true
    ) {
        throw new Error(
            'Template mutation composition is not ready.',
        );
    }

    return createTemplateMutationService(dependencies);
}
