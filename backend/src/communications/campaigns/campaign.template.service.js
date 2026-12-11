import {
    queryRows,
} from '../../database/query.js';

import {
    assertPlainRecord,
} from '../communications.policy.js';

import {
    requireNewsletterTransaction,
} from '../newsletter/newsletter.policy.js';

import {
    resolveTrustedCommunicationPurpose,
} from '../purposes/purpose.registry.js';

import {
    normalizeCampaignPublicId,
    normalizeCampaignDatabaseId,
    assertCampaignActivationAllowed,
} from './campaign.policy.js';

export async function resolveCampaignTemplate(
    input,
    connection,
) {
    assertCampaignActivationAllowed();
    requireNewsletterTransaction(connection);

    assertPlainRecord(input, [
        'publicId',
        'channel',
        'purpose',
    ]);

    if (
        input.channel !== 'email' ||
        input.purpose !== 'newsletter'
    ) {
        throw new TypeError(
            'Invalid campaign template classification.',
        );
    }

    const publicId = normalizeCampaignPublicId(
        input.publicId,
    );

    const rows = await queryRows(
        `
        SELECT
            CAST(id AS CHAR) AS internal_id,
            public_id,
            code,
            channel,
            is_active
        FROM communication_templates
        WHERE public_id = ?
          AND channel = 'email'
          AND is_active = 1
        LIMIT 1
        FOR UPDATE
        `,
        [publicId],
        connection,
    );

    const template = rows[0];

    if (!template) {
        throw new Error(
            'Eligible campaign template unavailable.',
        );
    }

    const definition =
        resolveTrustedCommunicationPurpose({
            templateCode: template.code,
            channel: template.channel,
        });

    if (
        definition.purpose !== 'newsletter' ||
        definition.recipientType !== 'subscriber' ||
        definition.domain !== 'newsletter' ||
        !definition.channels.includes('email')
    ) {
        throw new Error(
            'Campaign template purpose is not authorized.',
        );
    }

    return Object.freeze({
        authorized: true,
        active: true,
        publicId: template.public_id,
        templateId: normalizeCampaignDatabaseId(
            template.internal_id,
        ),
        channel: 'email',
        purpose: 'newsletter',
        deliveryAuthorized: false,
    });
}

export const CAMPAIGN_TEMPLATE_CAPABILITIES =
    Object.freeze({
        trustedPurposeResolution: true,
        transactionalTemplateLock: true,
        activeTemplateRequired: true,
        subscriberTemplatesOnly: true,
        authenticationTemplatesAllowed: false,
        transactionalTemplatesAllowed: false,
        deliveryAuthorized: false,
        activationReady: false,
    });
