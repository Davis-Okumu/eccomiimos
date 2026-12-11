import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    normalizeCampaignDraft,
    normalizeCampaignPublicId,
    normalizeCampaignSchedule,
    normalizeCampaignDatabaseId,
    assertCampaignActivationAllowed,
} from './campaign.policy.js';

import {
    lockCampaign,
    persistCampaignDraft,
    updateCampaignDraft,
    scheduleCampaign,
    cancelCampaign,
} from './campaign.repository.js';

import {
    queryRows,
} from '../../database/query.js';

import {
    createCampaignPersistenceService,
} from './campaign.persistence.service.js';

import {
    createPersistentFingerprintService,
} from '../security/fingerprint-key.service.js';

const TRANSACTION_OPTIONS = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

export function createCampaignService({
    secret,
    encryptionKey,
    authorizeAdministrator,
    resolveCampaignTemplate,
    recordCampaignAudit,
}) {
    const persistence =
        createCampaignPersistenceService({
            secret,
            encryptionKey,
        });

    const fingerprints =
        createPersistentFingerprintService({
            secret,
        });

    if (
        typeof authorizeAdministrator !== 'function' ||
        typeof resolveCampaignTemplate !== 'function' ||
        typeof recordCampaignAudit !== 'function'
    ) {
        throw new TypeError(
            'Trusted campaign dependencies required.',
        );
    }

    async function executeAuthorized(
        operation,
        auth,
        auditContext,
        callback,
    ) {
        assertCampaignActivationAllowed();

        return withTransaction(
            async (connection) => {
                const authority =
                    await authorizeAdministrator({
                        operation,
                        auth,
                        auditContext,
                    }, connection);

                if (authority?.authorized !== true) {
                    throw new Error(
                        'Campaign authorization required.',
                    );
                }

                const administratorId =
                    normalizeCampaignDatabaseId(
                        authority.administratorId,
                    );

                const result = await callback(
                    administratorId,
                    connection,
                );

                const audit = await recordCampaignAudit({
                    operation,
                    administratorId,
                    resourcePublicId:
                        result?.publicId ?? null,
                    auditContext,
                }, connection);

                if (audit?.recorded !== true) {
                    throw new Error('Campaign audit failed.');
                }

                return result;
            },
            TRANSACTION_OPTIONS,
        );
    }

    async function resolveTemplate(publicId, connection) {
        const template = await resolveCampaignTemplate({
            publicId,
            channel: 'email',
            purpose: 'newsletter',
        }, connection);

        if (
            template?.authorized !== true ||
            template?.active !== true ||
            template?.channel !== 'email' ||
            template?.purpose !== 'newsletter'
        ) {
            throw new Error('Eligible campaign template required.');
        }

        return normalizeCampaignDatabaseId(template.templateId);
    }

    async function createDraft(input, auth, auditContext) {
        const draft = normalizeCampaignDraft(input);

        return executeAuthorized(
            'create',
            auth,
            auditContext,
            async (administratorId, connection) => {
                const templateId = await resolveTemplate(
                    draft.templatePublicId,
                    connection,
                );

                return persistCampaignDraft({
                    draft: {
                        name: draft.name,
                        templatePublicId:
                            draft.templatePublicId,
                        audience: draft.audience,
                    },
                    administratorId,
                    templateId,
                }, connection);
            },
        );
    }

    async function editDraft(
        publicId,
        input,
        auth,
        auditContext,
    ) {
        const id = normalizeCampaignPublicId(publicId);
        const draft = normalizeCampaignDraft(input);

        return executeAuthorized(
            'update',
            auth,
            auditContext,
            async (_administratorId, connection) => {
                const templateId = await resolveTemplate(
                    draft.templatePublicId,
                    connection,
                );

                return updateCampaignDraft({
                    publicId: id,
                    templateId,
                    draft: {
                        name: draft.name,
                        templatePublicId:
                            draft.templatePublicId,
                        audience: draft.audience,
                    },
                }, connection);
            },
        );
    }

    async function schedule(
        publicId,
        scheduledAt,
        auth,
        auditContext,
    ) {
        const id = normalizeCampaignPublicId(publicId);
        const date = normalizeCampaignSchedule(scheduledAt);

        return executeAuthorized(
            'schedule',
            auth,
            auditContext,
            async (_administratorId, connection) => {
                const campaign = await lockCampaign(
                    id,
                    connection,
                );

                if (
                    !campaign ||
                    campaign.status !== 'draft'
                ) {
                    throw new Error('Campaign draft unavailable.');
                }

                const templates = await queryRows(
                    `
                    SELECT public_id
                    FROM communication_templates
                    WHERE id = ?
                      AND channel = 'email'
                      AND is_active = 1
                    LIMIT 1
                    FOR UPDATE
                    `,
                    [campaign.template_id],
                    connection,
                );

                if (templates.length !== 1) {
                    throw new Error(
                        'Campaign template unavailable.',
                    );
                }

                const templatePublicId =
                    normalizeCampaignPublicId(
                        templates[0].public_id,
                    );

                const authorizedTemplateId =
                    await resolveTemplate(
                        templatePublicId,
                        connection,
                    );

                if (
                    authorizedTemplateId !==
                        normalizeCampaignDatabaseId(
                            campaign.template_id,
                        )
                ) {
                    throw new Error(
                        'Campaign template authorization mismatch.',
                    );
                }

                const snapshot =
                    await persistence.prepareCampaignSnapshot({
                        campaignPublicId: id,
                        authorizedTemplatePublicId:
                            templatePublicId,
                    }, connection);

                if (
                    snapshot?.prepared !== true ||
                    snapshot.deliveryAuthorized !== false
                ) {
                    throw new Error(
                        'Campaign snapshot preparation failed.',
                    );
                }

                const scheduled = await scheduleCampaign({
                    publicId: id,
                    scheduledAt: date,
                }, connection);

                if (scheduled?.status !== 'scheduled') {
                    throw new Error(
                        'Campaign scheduling failed.',
                    );
                }

                return Object.freeze({
                    ...scheduled,
                    snapshotPublicId: snapshot.publicId,
                    deliveryAuthorized: false,
                });
            },
        );
    }

    async function cancel(publicId, auth, auditContext) {
        const id = normalizeCampaignPublicId(publicId);

        return executeAuthorized(
            'cancel',
            auth,
            auditContext,
            async (_administratorId, connection) => {
                await fingerprints.assertRegisteredKey(
                    connection,
                );

                const cancelled = await cancelCampaign(
                    id,
                    connection,
                );

                if (cancelled?.status !== 'cancelled') {
                    throw new Error(
                        'Campaign cancellation failed.',
                    );
                }

                const deliveries =
                    await persistence.cancelProtectedCampaignDeliveries(
                        id,
                        connection,
                    );

                if (deliveries?.cancelled !== true) {
                    throw new Error(
                        'Protected delivery cancellation failed.',
                    );
                }

                return Object.freeze({
                    ...cancelled,
                    cancelledDeliveryCount:
                        deliveries.affectedCount,
                    deliveryAuthorized: false,
                });
            },
        );
    }

    async function statistics(
        publicId,
        auth,
        auditContext,
    ) {
        const id = normalizeCampaignPublicId(publicId);

        return executeAuthorized(
            'read',
            auth,
            auditContext,
            async (_administratorId, connection) => {
                return persistence.getProtectedCampaignStatistics(
                    id,
                    connection,
                );
            },
        );
    }

    return Object.freeze({
        createDraft,
        editDraft,
        schedule,
        cancel,
        statistics,
    });
}

export function getCampaignCapabilities() {
    return Object.freeze({
        administratorAuthorizationRequired: true,
        transactionalAuditRequired: true,
        newsletterTemplateRestriction: true,
        draftCreationPrepared: true,
        draftEditingPrepared: true,
        schedulingPersistencePrepared: true,
        cancellationPrepared: true,
        aggregateStatisticsPrepared: true,
        concreteAuthorizationIntegration: false,
        concreteAuditIntegration: false,
        templateVersionSnapshotImplemented: true,
        protectedCancellationIntegrated: true,
        protectedStatisticsIntegrated: true,
        finalDispatchAuthorizationImplemented: false,
        audienceEnrollmentImplemented: false,
        automaticDelivery: false,
        runtimeVerified: false,
        activationReady: false,
    });
}
