import {
    assertTemplateMutationWriteReady,
    recordTemplateAuditCompletion,
} from './communications.template-mutation.completion.js';

import {
    assertTemplateMutationOperation,
    assertTemplateMutationServiceEnabled,
    assertTemplateCreationInactive,
    assertTemplateActivationValue,
} from './communications.template-mutation.policy.js';

import {
    parseTemplateCreation,
    parseTemplateUpdate,
    parseTemplateActivation,
    parseTemplateMutationPublicId,
} from './communications.template-mutation.validation.js';

import {
    lockTemplateForMutation,
    lockTemplateIdentity,
    insertInactiveTemplate,
    updateTemplateContent,
    updateTemplateActivation,
} from './communications.template-mutation.repository.js';

import {
    verifyTemplateMutationCredentials,
    consumeTemplateMutationCredentials,
    createTemplateMutationTargetScope,
    getTemplateMutationPermission,
} from './communications.template-mutation.credentials.js';

import {
    assertTrustedTemplateMutationPurpose,
} from './communications.template-mutation.purpose.js';

import {
    authorizeCommunicationsAdministrator,
} from './communications.authorization.js';

import {
    assertAuditContext,
} from '../../modules/audit/audit.context.js';

import {
    assertTemplateMutationDependencies,
    assertTemplateMutationIntegrationReady,
    assertTemplateMutationTransaction,
} from './communications.template-mutation.contract.js';

const RESOURCE = 'communication_templates';

function assertReady() {
    assertTemplateMutationServiceEnabled();
    assertTemplateMutationIntegrationReady();
}

function assertMutationAuthority(authority, operation) {
    if (
        authority?.authorized !== true ||
        authority.resource !== RESOURCE ||
        authority.operation !== operation ||
        authority.administratorId == null
    ) {
        throw new Error(
            'Template mutation authorization was not established.',
        );
    }

    return authority;
}

function assertExistingTemplate(template, publicId) {
    if (
        !template ||
        template.publicId !== publicId
    ) {
        throw new Error(
            'Communication template is unavailable.',
        );
    }

    return template;
}

function assertMutationResult(result, publicId) {
    if (
        !result ||
        typeof result.changed !== 'boolean' ||
        !result.template ||
        result.template.publicId !== publicId
    ) {
        throw new Error(
            'Invalid template mutation result.',
        );
    }

    return result;
}

function projectTemplate(template) {
    return Object.freeze({
        publicId: template.publicId,
        code: template.code,
        channel: template.channel,
        locale: template.locale,
        subjectTemplate: template.subjectTemplate,
        bodyTemplate: template.bodyTemplate,
        active: template.active,
        createdAt: template.createdAt,
        updatedAt: template.updatedAt,
    });
}

function buildAuditRecord({
    operation,
    authority,
    template,
    changed,
    reason,
    auditContext,
}) {
    return Object.freeze({
        resource: RESOURCE,
        operation,
        administratorId: authority.administratorId,
        resourcePublicId: template.publicId,
        changed,
        reason,
        auditContext,
        metadata: Object.freeze({
            templateCode: template.code,
            channel: template.channel,
            locale: template.locale,
            active: template.active,
        }),
    });
}

export function createTemplateMutationService(
    dependencies,
) {
    const adapters =
        assertTemplateMutationDependencies(dependencies);

    async function executeMutation({
        operation,
        auth,
        auditContext,
        credentials,
        target,
        reason,
        work,
    }) {
        assertReady();
        assertTemplateMutationOperation(operation);

        const trustedAuditContext =
            assertAuditContext(auditContext);

        const permission =
            getTemplateMutationPermission(operation);

        const targetScope =
            createTemplateMutationTargetScope({
                operation,
                target,
            });

        return adapters.runTransaction(
            {
                auth,
                operation,
                targetScope,
                reason,
                requestId:
                    trustedAuditContext.requestId ?? null,
            },
            async (context) => {
                const connection =
                    assertTemplateMutationTransaction(
                        adapters.getTransactionConnection(
                            context,
                        ),
                    );

                const authority =
                    assertMutationAuthority(
                        await authorizeCommunicationsAdministrator(
                            {
                                resource: RESOURCE,
                                operation,
                                auth,
                                auditContext: trustedAuditContext,
                            },
                            connection,
                        ),
                        operation,
                    );

                const verification =
                    await verifyTemplateMutationCredentials({
                        context,
                        operation,
                        target,
                        auth,
                        credentials,
                    });

                if (verification?.verified !== true) {
                    return Object.freeze({
                        success: false,
                        reason: 'credential_verification_failed',
                    });
                }

                const result = await work({
                    context,
                    connection,
                    authority,
                    permission,
                    targetScope,
                    auditContext: trustedAuditContext,
                });

                return Object.freeze({
                    success: true,
                    changed: result.changed,
                    template: projectTemplate(result.template),
                });
            },
        );
    }

    async function createTemplate({
        input,
        auth,
        credentials,
        auditContext,
    }) {
        assertReady();

        const operation = 'create';
        const payload = parseTemplateCreation(input);

        const identity = Object.freeze({
            code: payload.code,
            channel: payload.channel,
            locale: payload.locale,
        });

        const target = JSON.stringify([
            identity.code,
            identity.channel,
            identity.locale,
        ]);

        return executeMutation({
            operation,
            auth,
            credentials,
            auditContext,
            target,
            reason: payload.reason,

            async work({
                context,
                connection,
                authority,
                auditContext: trustedAuditContext,
            }) {
                const classification =
                    assertTrustedTemplateMutationPurpose({
                        code: identity.code,
                        channel: identity.channel,
                        operation,
                    });

                assertTemplateCreationInactive(false);

                await adapters.validateTemplateContent({
                    operation,
                    identity,
                    classification,
                    subjectTemplate: payload.subjectTemplate,
                    bodyTemplate: payload.bodyTemplate,
                    active: false,
                });

                const existing =
                    await lockTemplateIdentity(
                        connection,
                        identity,
                    );

                if (existing) {
                    throw new Error(
                        'Communication template already exists.',
                    );
                }

                await consumeTemplateMutationCredentials({
                    context,
                    operation,
                    target,
                });

                assertTemplateMutationWriteReady(
                    context,
                    connection,
                );

                const template =
                    await insertInactiveTemplate(
                        connection,
                        {
                            ...identity,
                            subjectTemplate:
                                payload.subjectTemplate,
                            bodyTemplate:
                                payload.bodyTemplate,
                            reason: payload.reason,
                        },
                    );

                if (
                    !template ||
                    template.active !== false ||
                    template.code !== identity.code ||
                    template.channel !== identity.channel ||
                    template.locale !== identity.locale
                ) {
                    throw new Error(
                        'Invalid inactive template creation result.',
                    );
                }

                const auditReceipt = await adapters.recordMutationAudit(
                    buildAuditRecord({
                        operation,
                        authority,
                        template,
                        changed: true,
                        reason: payload.reason,
                        auditContext: trustedAuditContext,
                    }),
                    connection,
                );

                recordTemplateAuditCompletion(
                    context,
                    auditReceipt,
                    connection,
                );

                return {
                    changed: true,
                    template,
                };
            },
        });
    }

    async function updateTemplate({
        publicId,
        input,
        auth,
        credentials,
        auditContext,
    }) {
        assertReady();

        const operation = 'update';
        const target =
            parseTemplateMutationPublicId(publicId);

        const payload = parseTemplateUpdate(input);

        return executeMutation({
            operation,
            auth,
            credentials,
            auditContext,
            target,
            reason: payload.reason,

            async work({
                context,
                connection,
                authority,
                auditContext: trustedAuditContext,
            }) {
                const existing = assertExistingTemplate(
                    await lockTemplateForMutation(
                        connection,
                        target,
                    ),
                    target,
                );

                const classification =
                    assertTrustedTemplateMutationPurpose({
                        code: existing.code,
                        channel: existing.channel,
                        operation,
                    });

                const content = {
                    subjectTemplate:
                        Object.hasOwn(
                            payload,
                            'subjectTemplate',
                        )
                            ? payload.subjectTemplate
                            : existing.subjectTemplate,

                    bodyTemplate:
                        Object.hasOwn(
                            payload,
                            'bodyTemplate',
                        )
                            ? payload.bodyTemplate
                            : existing.bodyTemplate,
                };

                await adapters.validateTemplateContent({
                    operation,
                    identity: {
                        code: existing.code,
                        channel: existing.channel,
                        locale: existing.locale,
                    },
                    classification,
                    ...content,
                    active: existing.active,
                });

                await consumeTemplateMutationCredentials({
                    context,
                    operation,
                    target,
                });

                assertTemplateMutationWriteReady(
                    context,
                    connection,
                );

                const result = assertMutationResult(
                    await updateTemplateContent(
                        connection,
                        target,
                        {
                            ...content,
                            reason: payload.reason,
                        },
                    ),
                    target,
                );

                if (
                    result.template.code !== existing.code ||
                    result.template.channel !== existing.channel ||
                    result.template.locale !== existing.locale ||
                    result.template.active !== existing.active
                ) {
                    throw new Error(
                        'Template identity or activation changed unexpectedly.',
                    );
                }

                const auditReceipt = await adapters.recordMutationAudit(
                    buildAuditRecord({
                        operation,
                        authority,
                        template: result.template,
                        changed: result.changed,
                        reason: payload.reason,
                        auditContext: trustedAuditContext,
                    }),
                    connection,
                );

                recordTemplateAuditCompletion(
                    context,
                    auditReceipt,
                    connection,
                );

                return result;
            },
        });
    }

    async function setTemplateActivation({
        publicId,
        input,
        auth,
        credentials,
        auditContext,
    }) {
        assertReady();

        const target =
            parseTemplateMutationPublicId(publicId);

        const payload =
            parseTemplateActivation(input);

        assertTemplateActivationValue(payload.active);

        const operation = payload.active
            ? 'activate'
            : 'deactivate';

        return executeMutation({
            operation,
            auth,
            credentials,
            auditContext,
            target,
            reason: payload.reason,

            async work({
                context,
                connection,
                authority,
                auditContext: trustedAuditContext,
            }) {
                const existing = assertExistingTemplate(
                    await lockTemplateForMutation(
                        connection,
                        target,
                    ),
                    target,
                );

                const classification =
                    assertTrustedTemplateMutationPurpose({
                        code: existing.code,
                        channel: existing.channel,
                        operation,
                    });

                if (payload.active) {
                    await adapters.validateTemplateContent({
                        operation,
                        identity: {
                            code: existing.code,
                            channel: existing.channel,
                            locale: existing.locale,
                        },
                        classification,
                        subjectTemplate:
                            existing.subjectTemplate,
                        bodyTemplate:
                            existing.bodyTemplate,
                        active: true,
                    });
                }

                await consumeTemplateMutationCredentials({
                    context,
                    operation,
                    target,
                });

                assertTemplateMutationWriteReady(
                    context,
                    connection,
                );

                const result = assertMutationResult(
                    await updateTemplateActivation(
                        connection,
                        target,
                        {
                            active: payload.active,
                            reason: payload.reason,
                        },
                    ),
                    target,
                );

                if (
                    result.template.active !== payload.active ||
                    result.template.code !== existing.code ||
                    result.template.channel !== existing.channel ||
                    result.template.locale !== existing.locale ||
                    result.template.subjectTemplate !==
                        existing.subjectTemplate ||
                    result.template.bodyTemplate !==
                        existing.bodyTemplate
                ) {
                    throw new Error(
                        'Unexpected template activation result.',
                    );
                }

                const auditReceipt = await adapters.recordMutationAudit(
                    buildAuditRecord({
                        operation,
                        authority,
                        template: result.template,
                        changed: result.changed,
                        reason: payload.reason,
                        auditContext: trustedAuditContext,
                    }),
                    connection,
                );

                recordTemplateAuditCompletion(
                    context,
                    auditReceipt,
                    connection,
                );

                return result;
            },
        });
    }

    return Object.freeze({
        createTemplate,
        updateTemplate,
        setTemplateActivation,
    });
}
