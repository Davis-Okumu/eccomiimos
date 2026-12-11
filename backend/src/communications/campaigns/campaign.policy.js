import {
    assertPlainRecord,
    assertCommunicationPublicId,
    normalizeCommunicationDatabaseId,
} from '../communications.policy.js';

import {
    CAMPAIGN_STATUS,
    CAMPAIGN_AUDIENCE_TYPE,
    CAMPAIGN_LIMITS,
} from './campaign.constants.js';

export function normalizeCampaignAudience(input) {
    assertPlainRecord(input, ['type']);

    if (
        input.type !==
        CAMPAIGN_AUDIENCE_TYPE.CONFIRMED_SUBSCRIBERS
    ) {
        throw new TypeError('Unsupported campaign audience.');
    }

    return Object.freeze({
        type: input.type,
    });
}

export function normalizeCampaignDraft(input) {
    assertPlainRecord(input, [
        'name',
        'templatePublicId',
        'audience',
    ]);

    if (typeof input.name !== 'string') {
        throw new TypeError('Invalid campaign name.');
    }

    const name = input.name.trim();

    if (
        name.length === 0 ||
        name.length > CAMPAIGN_LIMITS.maximumNameLength ||
        /[\u0000-\u001f\u007f]/u.test(name)
    ) {
        throw new TypeError('Invalid campaign name.');
    }

    return Object.freeze({
        name,
        templatePublicId:
            assertCommunicationPublicId(
                input.templatePublicId,
            ),
        audience: normalizeCampaignAudience(input.audience),
        channel: 'email',
    });
}

export function normalizeCampaignSchedule(
    value,
    now = Date.now(),
) {
    if (
        typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
    ) {
        throw new TypeError('Canonical UTC timestamp required.');
    }

    const date = new Date(value);

    if (
        !Number.isFinite(date.getTime()) ||
        date.toISOString() !== value ||
        !Number.isSafeInteger(now)
    ) {
        throw new TypeError('Invalid campaign schedule.');
    }

    const delay = date.getTime() - now;

    if (
        delay <
            CAMPAIGN_LIMITS.minimumScheduleDelaySeconds * 1000 ||
        delay >
            CAMPAIGN_LIMITS.maximumScheduleDays * 86400000
    ) {
        throw new TypeError('Campaign schedule outside permitted range.');
    }

    return date.toISOString();
}

export function normalizeCampaignDatabaseId(value) {
    return normalizeCommunicationDatabaseId(value);
}

export function normalizeCampaignPublicId(value) {
    return assertCommunicationPublicId(value);
}

export function assertCampaignStatus(value) {
    if (!Object.values(CAMPAIGN_STATUS).includes(value)) {
        throw new TypeError('Invalid campaign status.');
    }

    return value;
}

export function assertCampaignActivationAllowed() {
    throw new Error('Campaign activation is locked.');
}
