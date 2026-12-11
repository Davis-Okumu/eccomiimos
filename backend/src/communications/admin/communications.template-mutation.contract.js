export const TEMPLATE_MUTATION_SERVICE_CAPABILITIES =
    Object.freeze({
        creationPrepared: true,
        contentUpdatePrepared: true,
        activationPrepared: true,
        deactivationPrepared: true,
        operationAuthorizationRequired: true,
        freshCredentialsRequired: true,
        trustedPurposeRequired: true,
        transactionalAuditRequired: true,
        rowLockRequired: true,
        inactiveCreationRequired: true,
        transactionCoordinatorConnected: true,
        contentPolicyConnected: true,
        auditAdapterConnected: true,
        serviceReady: false,
    });

const REQUIRED_DEPENDENCIES = Object.freeze([
    'runTransaction',
    'getTransactionConnection',
    'validateTemplateContent',
    'recordMutationAudit',
]);

export function assertTemplateMutationDependencies(
    dependencies,
) {
    if (
        !dependencies ||
        typeof dependencies !== 'object'
    ) {
        throw new TypeError(
            'Template mutation dependencies required.',
        );
    }

    for (const name of REQUIRED_DEPENDENCIES) {
        if (typeof dependencies[name] !== 'function') {
            throw new TypeError(
                `Missing template mutation dependency: ${name}`,
            );
        }
    }

    return Object.freeze(
        Object.fromEntries(
            REQUIRED_DEPENDENCIES.map(
                (name) => [name, dependencies[name]],
            ),
        ),
    );
}

export function assertTemplateMutationIntegrationReady() {
    const capabilities =
        TEMPLATE_MUTATION_SERVICE_CAPABILITIES;

    if (
        capabilities.transactionCoordinatorConnected !== true ||
        capabilities.contentPolicyConnected !== true ||
        capabilities.auditAdapterConnected !== true ||
        capabilities.serviceReady !== true
    ) {
        throw new Error(
            'Template mutation integration is not ready.',
        );
    }
}

export function assertTemplateMutationTransaction(
    connection,
) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.commit !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'Template mutation transaction required.',
        );
    }

    return connection;
}
