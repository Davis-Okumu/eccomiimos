import {
    createBusinessDraftPublicId,
    resolveBusinessDraftVariables,
    normalizeBusinessDraftSchedule,
} from './business-communication-draft.policy.js';

import {
    requireNotificationTransaction,
} from './business-notification.policy.js';

function blocked(reason) {
    return Object.freeze({
        status: 'blocked',
        reason,
        messagePublicId: null,
        deliveryAllowed: false,
        queueAllowed: false,
    });
}

/**
 * Internal service only.
 *
 * The real composition connects all dependencies to
 * canonical repositories and protected message services.
 *
 * No provider dispatch or queue operation is available.
 */
export function createBusinessDraftMaterializer({
    findEvent,
    findRecipient,
    verifyDomain,
    inspectEligibility,
    findSchedule,
    resolveTemplate,
    createDraft,
    resolveDomainVariables = async () => ({}),
} = {}) {
    const dependencies = [
        findEvent,
        findRecipient,
        verifyDomain,
        inspectEligibility,
        findSchedule,
        resolveTemplate,
        createDraft,
        resolveDomainVariables,
    ];

    if (
        dependencies.some(
            dependency => typeof dependency !== 'function',
        )
    ) {
        throw new TypeError(
            'Complete protected draft dependencies are required.',
        );
    }

    async function authorize(
        eventPublicId,
        channel,
        connection,
    ) {
        requireNotificationTransaction(connection);

        const messagePublicId =
            createBusinessDraftPublicId(
                eventPublicId,
                channel,
            );

        const event = await findEvent(
            eventPublicId,
            connection,
        );

        if (!event) {
            return blocked('EVENT_UNAVAILABLE_OR_EXPIRED');
        }

        if (event.publicId !== eventPublicId) {
            throw new Error(
                'Protected communication event identity mismatch.',
            );
        }

        const candidates = event.candidates.filter(
            candidate => candidate.channel === channel,
        );

        if (candidates.length !== 1) {
            return blocked('CHANNEL_NOT_REGISTERED');
        }

        const candidate = candidates[0];

        if (
            candidate.purpose !== 'transactional' ||
            candidate.recipientType !== 'client'
        ) {
            return blocked('PURPOSE_NOT_AUTHORIZED');
        }

        const owner = Object.freeze({
            ownerType: 'client',
            ownerId: event.clientId,
        });

        const account = await findRecipient(
            {
                owner,
                channel,
                purpose: 'transactional',
            },
            connection,
        );

        if (
            !account ||
            account.verified !== true ||
            account.channel !== channel ||
            account.owner?.ownerType !== 'client' ||
            String(account.owner?.ownerId) !==
                String(event.clientId) ||
            typeof account.recipient !== 'string' ||
            !account.recipient
        ) {
            return blocked('VERIFIED_RECIPIENT_UNAVAILABLE');
        }

        const domainCandidate = Object.freeze({
            templateCode: candidate.templateCode,
            channel,
            clientId: event.clientId,
            subjectPublicId: event.subjectPublicId,
        });

        const verified = await verifyDomain(
            domainCandidate,
            connection,
        );

        if (verified !== true) {
            return blocked('BUSINESS_STATE_UNAVAILABLE');
        }

        const eligibility = await inspectEligibility(
            {
                owner,
                channel,
                purpose: 'transactional',
                recipient: account.recipient,
                templateCode: candidate.templateCode,
            },
            connection,
        );

        if (eligibility?.eligible !== true) {
            return blocked('RECIPIENT_NOT_ELIGIBLE');
        }

        const schedule = await findSchedule(
            eventPublicId,
            connection,
        );

        if (!schedule) {
            return blocked('EVENT_UNAVAILABLE_OR_EXPIRED');
        }

        const dates =
            normalizeBusinessDraftSchedule(schedule);

        const template = await resolveTemplate(
            {
                code: candidate.templateCode,
                channel,
            },
            connection,
        );

        if (!template || template.active !== true) {
            return blocked('TEMPLATE_UNAVAILABLE');
        }

        const domainVariables = await resolveDomainVariables(
            domainCandidate,
            template,
            connection,
        );

        const variables = resolveBusinessDraftVariables(
            event,
            template,
            domainVariables,
        );

        return Object.freeze({
            status: 'authorized',
            template,
            input: Object.freeze({
                publicId: messagePublicId,
                clientId: event.clientId,
                administratorId: null,
                channel,
                messageType: 'transactional',
                recipient: account.recipient,
                templateCode: candidate.templateCode,
                requestedLocale: template.locale,
                variables,
                scheduledAt: dates.scheduledAt,
                expiresAt: dates.expiresAt,
            }),
        });
    }

    async function materialize(
        eventPublicId,
        channel,
        connection,
    ) {
        const authorization = await authorize(
            eventPublicId,
            channel,
            connection,
        );

        if (authorization.status !== 'authorized') {
            return authorization;
        }

        const messagePublicId = authorization.input.publicId;

        const result = await createDraft(
            authorization.input,
            connection,
        );

        if (
            !result ||
            typeof result.created !== 'boolean' ||
            result.message?.publicId !== messagePublicId ||
            result.message?.status !== 'draft'
        ) {
            throw new Error(
                'Protected draft persistence was not confirmed.',
            );
        }

        return Object.freeze({
            status: 'draft',
            created: result.created,
            messagePublicId,
            channel,
            deliveryAllowed: false,
            queueAllowed: false,
        });
    }

    return Object.freeze({
        materialize,
        authorize,
    });
}