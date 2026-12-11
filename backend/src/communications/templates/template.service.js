import {
    NotFoundError,
} from '../../errors/index.js';

import {
    assertCommunicationChannel,
    assertTemplateCode,
} from '../communications.policy.js';

import {
    getCommunicationLocaleCandidates,
} from './locale.policy.js';

import {
    findTemplateByIdentity,
} from './template.repository.js';

/**
 * Internal template resolution service.
 *
 * This service is not an HTTP authorization boundary.
 * Template source must not be exposed through public routes.
 */
export async function resolveActiveTemplate(
    {
        kind,
        code,
        channel,
        requestedLocale,
    },
    executor,
) {
    const normalizedCode = assertTemplateCode(code);

    const normalizedChannel =
        assertCommunicationChannel(channel);

    const candidates = getCommunicationLocaleCandidates(
        requestedLocale,
    );

    for (const locale of candidates) {
        const template = await findTemplateByIdentity(
            {
                kind,
                code: normalizedCode,
                channel: normalizedChannel,
                locale,
                activeOnly: true,
            },
            executor,
        );

        if (template) {
            return template;
        }
    }

    throw new NotFoundError();
}

export async function resolveCommunicationTemplate(
    options,
    executor,
) {
    return resolveActiveTemplate(
        {
            ...options,
            kind: 'communication',
        },
        executor,
    );
}

export async function resolveNotificationTemplate(
    options,
    executor,
) {
    return resolveActiveTemplate(
        {
            ...options,
            kind: 'notification',
        },
        executor,
    );
}
