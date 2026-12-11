import { randomUUID } from 'node:crypto';

import {
    queryRows,
    executeMutation,
} from '../../database/query.js';

import {
    requireNewsletterTransaction,
    assertNewsletterMutation,
} from '../newsletter/newsletter.policy.js';

import {
    normalizeCampaignDatabaseId,
    normalizeCampaignPublicId,
    normalizeCampaignDraft,
    normalizeCampaignSchedule,
    assertCampaignActivationAllowed,
} from './campaign.policy.js';

export async function lockCampaign(
    publicId,
    connection,
) {
    requireNewsletterTransaction(connection);

    const rows = await queryRows(
        `
        SELECT
            CAST(id AS CHAR) AS internal_id,
            public_id,
            CAST(template_id AS CHAR) AS template_id,
            name,
            channel,
            status,
            audience_filters
        FROM communication_campaigns
        WHERE public_id = ?
        LIMIT 1
        FOR UPDATE
        `,
        [normalizeCampaignPublicId(publicId)],
        connection,
    );

    return rows[0] ?? null;
}

export async function persistCampaignDraft(
    input,
    connection,
) {
    assertCampaignActivationAllowed();
    requireNewsletterTransaction(connection);

    const draft = normalizeCampaignDraft(input.draft);

    const administratorId = normalizeCampaignDatabaseId(
        input.administratorId,
    );

    const templateId = normalizeCampaignDatabaseId(
        input.templateId,
    );

    const publicId = randomUUID();

    const result = await executeMutation(
        `
        INSERT INTO communication_campaigns (
            public_id,
            created_by_admin_id,
            template_id,
            name,
            channel,
            audience_filters,
            status
        )
        VALUES (?, ?, ?, ?, 'email', ?, 'draft')
        `,
        [
            publicId,
            administratorId,
            templateId,
            draft.name,
            JSON.stringify(draft.audience),
        ],
        connection,
    );

    assertNewsletterMutation(result);

    return Object.freeze({
        publicId,
        status: 'draft',
    });
}

export async function updateCampaignDraft(
    input,
    connection,
) {
    assertCampaignActivationAllowed();
    requireNewsletterTransaction(connection);

    const draft = normalizeCampaignDraft(input.draft);

    const campaign = await lockCampaign(
        input.publicId,
        connection,
    );

    if (!campaign || campaign.status !== 'draft') {
        throw new Error('Editable campaign draft unavailable.');
    }

    const result = await executeMutation(
        `
        UPDATE communication_campaigns
        SET
            name = ?,
            template_id = ?,
            audience_filters = ?
        WHERE id = ?
          AND status = 'draft'
        `,
        [
            draft.name,
            normalizeCampaignDatabaseId(input.templateId),
            JSON.stringify(draft.audience),
            campaign.internal_id,
        ],
        connection,
    );

    if (![0, 1].includes(result.affectedRows)) {
        throw new Error('Unexpected campaign mutation count.');
    }

    return Object.freeze({
        publicId: campaign.public_id,
        status: 'draft',
    });
}

export async function scheduleCampaign(
    input,
    connection,
) {
    assertCampaignActivationAllowed();
    requireNewsletterTransaction(connection);

    const scheduledAt = normalizeCampaignSchedule(
        input.scheduledAt,
    );

    const campaign = await lockCampaign(
        input.publicId,
        connection,
    );

    if (!campaign || campaign.status !== 'draft') {
        throw new Error('Campaign cannot be scheduled.');
    }

    const result = await executeMutation(
        `
        UPDATE communication_campaigns
        SET
            status = 'scheduled',
            scheduled_at = ?
        WHERE id = ?
          AND status = 'draft'
          AND template_id IS NOT NULL
          AND ? > UTC_TIMESTAMP(6)
        `,
        [
            scheduledAt.replace('T', ' ').replace('Z', ''),
            campaign.internal_id,
            scheduledAt.replace('T', ' ').replace('Z', ''),
        ],
        connection,
    );

    assertNewsletterMutation(result);

    return Object.freeze({
        publicId: campaign.public_id,
        status: 'scheduled',
        scheduledAt,
    });
}

export async function cancelCampaign(
    publicId,
    connection,
) {
    assertCampaignActivationAllowed();
    requireNewsletterTransaction(connection);

    const campaign = await lockCampaign(
        publicId,
        connection,
    );

    if (
        !campaign ||
        !['draft', 'scheduled'].includes(campaign.status)
    ) {
        throw new Error('Campaign cannot be cancelled.');
    }

    const result = await executeMutation(
        `
        UPDATE communication_campaigns
        SET
            status = 'cancelled',
            completed_at = UTC_TIMESTAMP(6)
        WHERE id = ?
          AND status IN ('draft', 'scheduled')
        `,
        [campaign.internal_id],
        connection,
    );

    assertNewsletterMutation(result);

    return Object.freeze({
        publicId: campaign.public_id,
        status: 'cancelled',
    });
}

export async function getCampaignStatistics(
    publicId,
    connection,
) {
    assertCampaignActivationAllowed();
    requireNewsletterTransaction(connection);

    const campaign = await lockCampaign(
        publicId,
        connection,
    );

    if (!campaign) {
        return null;
    }

    const rows = await queryRows(
        `
        SELECT
            status,
            CAST(COUNT(*) AS CHAR) AS recipient_count
        FROM campaign_recipients
        WHERE campaign_id = ?
        GROUP BY status
        `,
        [campaign.internal_id],
        connection,
    );

    return Object.freeze({
        publicId: campaign.public_id,
        status: campaign.status,
        recipients: Object.freeze(
            rows.map((row) => Object.freeze({
                status: row.status,
                count: row.recipient_count,
            })),
        ),
    });
}
