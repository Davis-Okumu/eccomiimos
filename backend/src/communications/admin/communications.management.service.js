import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    queryRows,
} from '../../database/query.js';

import {
    assertPlainRecord,
} from '../communications.policy.js';

import {
    createCampaignService,
} from '../campaigns/campaign.service.js';

import {
    resolveCampaignTemplate,
} from '../campaigns/campaign.template.service.js';

import {
    normalizeCampaignPublicId,
    assertCampaignActivationAllowed,
} from '../campaigns/campaign.policy.js';

import {
    assertNewsletterActivationAllowed,
} from '../newsletter/newsletter.policy.js';

import {
    listNewsletterSubscribers,
    inspectNewsletterSubscriber,
    getNewsletterStatistics,
} from '../newsletter/newsletter.admin.repository.js';

import {
    authorizeCommunicationsAdministrator,
} from './communications.authorization.js';

import {
    recordCommunicationsManagementAudit,
} from './communications.audit.js';

const TRANSACTION_OPTIONS = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

const CAMPAIGN_STATUSES = Object.freeze([
    'draft',
    'scheduled',
    'processing',
    'completed',
    'cancelled',
]);

function normalizeCampaignPagination(input = {}) {
    assertPlainRecord(input, [
        'limit',
        'beforePublicId',
        'status',
    ]);

    const limit = input.limit ?? 25;
    const status = input.status ?? null;

    if (
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 100
    ) {
        throw new TypeError(
            'Campaign page limit must be between 1 and 100.',
        );
    }

    if (
        status !== null &&
        !CAMPAIGN_STATUSES.includes(status)
    ) {
        throw new TypeError(
            'Invalid campaign status filter.',
        );
    }

    return Object.freeze({
        limit,
        status,
        beforePublicId:
            input.beforePublicId == null
                ? null
                : normalizeCampaignPublicId(
                    input.beforePublicId,
                ),
    });
}

async function listCampaignRecords(input, connection) {
    const options = normalizeCampaignPagination(input);

    let cursorId = null;

    if (options.beforePublicId !== null) {
        const cursors = await queryRows(
            `
            SELECT CAST(id AS CHAR) AS internal_id
            FROM communication_campaigns
            WHERE public_id = ?
              AND channel = 'email'
            LIMIT 1
            `,
            [options.beforePublicId],
            connection,
        );

        if (cursors.length !== 1) {
            throw new Error('Invalid campaign cursor.');
        }

        cursorId = cursors[0].internal_id;
    }

    const rows = await queryRows(
        `
        SELECT
            c.public_id,
            c.name,
            c.status,
            t.public_id AS template_public_id,
            c.scheduled_at,
            c.completed_at,
            c.created_at
        FROM communication_campaigns c
        INNER JOIN communication_templates t
            ON t.id = c.template_id
        WHERE c.channel = 'email'
          AND t.channel = 'email'
          AND t.code = 'newsletter_campaign'
          AND (? IS NULL OR c.status = ?)
          AND (? IS NULL OR c.id < ?)
        ORDER BY c.id DESC
        LIMIT ?
        `,
        [
            options.status,
            options.status,
            cursorId,
            cursorId,
            options.limit + 1,
        ],
        connection,
    );

    const hasMore = rows.length > options.limit;

    const items = rows
        .slice(0, options.limit)
        .map(row => Object.freeze({
            publicId: row.public_id,
            name: row.name,
            status: row.status,
            templatePublicId: row.template_public_id,
            scheduledAt: row.scheduled_at,
            completedAt: row.completed_at,
            createdAt: row.created_at,
        }));

    return Object.freeze({
        items: Object.freeze(items),
        hasMore,
        nextCursor:
            hasMore ? items.at(-1).publicId : null,
        deliveryAuthorized: false,
    });
}

export function createCommunicationsManagementService({
    secret,
    encryptionKey,
}) {
    const campaign = createCampaignService({
        secret,
        encryptionKey,

        authorizeAdministrator(input, connection) {
            return authorizeCommunicationsAdministrator(
                {
                    ...input,
                    resource: 'campaigns',
                },
                connection,
            );
        },

        resolveCampaignTemplate,

        recordCampaignAudit(input, connection) {
            return recordCommunicationsManagementAudit(
                {
                    ...input,
                    resource: 'campaigns',
                },
                connection,
            );
        },
    });

    async function executeRead(
        resource,
        auth,
        auditContext,
        callback,
    ) {
        if (resource === 'newsletter') {
            assertNewsletterActivationAllowed();
        } else if (resource === 'campaigns') {
            assertCampaignActivationAllowed();
        } else {
            throw new TypeError(
                'Unsupported communications resource.',
            );
        }

        return withTransaction(
            async connection => {
                const authority =
                    await authorizeCommunicationsAdministrator(
                        {
                            resource,
                            operation: 'read',
                            auth,
                            auditContext,
                        },
                        connection,
                    );

                if (authority.authorized !== true) {
                    throw new Error(
                        'Communications authorization failed.',
                    );
                }

                const result = await callback(connection);

                const audit =
                    await recordCommunicationsManagementAudit(
                        {
                            resource,
                            operation: 'read',
                            administratorId:
                                authority.administratorId,
                            resourcePublicId:
                                result?.publicId ?? null,
                            auditContext,
                        },
                        connection,
                    );

                if (audit.recorded !== true) {
                    throw new Error(
                        'Communications audit failed.',
                    );
                }

                return result;
            },
            TRANSACTION_OPTIONS,
        );
    }

    const newsletter = Object.freeze({
        list(input, auth, auditContext) {
            return executeRead(
                'newsletter',
                auth,
                auditContext,
                connection =>
                    listNewsletterSubscribers(
                        input,
                        connection,
                    ),
            );
        },

        inspect(publicId, auth, auditContext) {
            return executeRead(
                'newsletter',
                auth,
                auditContext,
                connection =>
                    inspectNewsletterSubscriber(
                        publicId,
                        connection,
                    ),
            );
        },

        statistics(auth, auditContext) {
            return executeRead(
                'newsletter',
                auth,
                auditContext,
                connection =>
                    getNewsletterStatistics(connection),
            );
        },
    });

    const campaigns = Object.freeze({
        list(input, auth, auditContext) {
            return executeRead(
                'campaigns',
                auth,
                auditContext,
                connection =>
                    listCampaignRecords(
                        input,
                        connection,
                    ),
            );
        },

        createDraft: campaign.createDraft,
        editDraft: campaign.editDraft,
        schedule: campaign.schedule,
        cancel: campaign.cancel,
        statistics: campaign.statistics,
    });

    return Object.freeze({
        newsletter,
        campaigns,
    });
}

export const COMMUNICATIONS_MANAGEMENT_CAPABILITIES =
    Object.freeze({
        newsletterListingPrepared: true,
        newsletterInspectionPrepared: true,
        newsletterStatisticsPrepared: true,
        campaignListingPrepared: true,
        campaignDraftManagementPrepared: true,
        campaignSchedulingPrepared: true,
        campaignCancellationPrepared: true,
        campaignStatisticsPrepared: true,
        concreteAuthorizationComposition: true,
        concreteAuditComposition: true,
        concreteTemplateComposition: true,
        administratorConsentMutation: false,
        suppressionBypass: false,
        providerDispatchEnabled: false,
        deliveryAuthorized: false,
        runtimeVerified: false,
        activationReady: false,
    });
