import {
    createBusinessDraftMaterializer,
} from './business-communication-draft.service.js';

import {
    createBusinessDraftPublicId,
} from './business-communication-draft.policy.js';

/**
 * Constructs an internal protected-draft service.
 *
 * The fingerprint secret must be supplied by trusted
 * persistent communication security configuration.
 *
 * No HTTP input may select this secret.
 * Construction does not send messages or start a worker.
 */
export async function createTrustedBusinessDraftApplication({
    secret,
} = {}) {
    if (secret == null) {
        throw new TypeError(
            'Persistent communication fingerprint key required.',
        );
    }

    const [
        eventRepository,
        domainRepository,
        preferenceRepository,
        preferenceService,
        preferenceMapping,
        suppressionModule,
        eligibilityPolicy,
        consentConstants,
        purposePolicy,
        templateService,
        messageService,
        communicationPolicy,
    ] = await Promise.all([
        import('./business-communication-event.repository.js'),
        import('./business-communication-domain.repository.js'),
        import('../../communications/preferences/preference.repository.js'),
        import('../../communications/preferences/preference.service.js'),
        import('../../communications/preferences/preference.mapping.js'),
        import('../../communications/suppressions/suppression.service.js'),
        import('../../communications/eligibility/eligibility.policy.js'),
        import('../../communications/consent/consent.constants.js'),
        import('../../communications/purposes/purpose.policy.js'),
        import('../../communications/templates/template.service.js'),
        import('../../communications/messages/message.service.js'),
        import('../../communications/communications.policy.js'),
    ]);

    const suppressions =
        suppressionModule.createCommunicationSuppressionService({
            secret,
        });

    const fingerprintModule = await import(
        '../../communications/security/fingerprint-key.service.js'
    );

    const fingerprint =
        fingerprintModule.createPersistentFingerprintService({
            secret,
        });

    const application =
        createBusinessDraftMaterializer({

            async findEvent(publicId, connection) {
                await fingerprint.assertRegisteredKey(
                    connection,
                );

                return eventRepository
                    .findFreshBusinessCommunicationEvent(
                        publicId,
                        connection,
                    );
            },

            resolveDomainVariables:
                domainRepository.resolveBusinessCommunicationVariables,

            verifyDomain:
                domainRepository.verifyBusinessCommunicationDomainState,

            async findRecipient(input, connection) {
                return preferenceRepository
                    .findAccountRecipient(
                        {
                            owner: input.owner,
                            channel: input.channel,
                        },
                        connection,
                        { lock: true },
                    );
            },

            async inspectEligibility(input, connection) {
                const classification =
                    purposePolicy.assertTrustedMessageClassification({
                        templateCode: input.templateCode,
                        channel: input.channel,
                        messageType: 'transactional',
                        clientId: input.owner.ownerId,
                        administratorId: null,
                    });

                const mapping =
                    preferenceMapping.resolveTrustedPreferenceMapping({
                        templateCode: classification.templateCode,
                        channel: classification.channel,
                    });

                if (
                    mapping.mapped !== true ||
                    mapping.purpose !== 'transactional' ||
                    mapping.recipientType !== 'client'
                ) {
                    return { eligible: false };
                }

                const recipient = {
                    owner: classification.owner,
                    channel: classification.channel,
                    purpose: classification.purpose,
                    recipient: input.recipient,
                };

                const verified =
                    await preferenceService
                        .verifyAccountCommunicationRecipient(
                            recipient,
                            connection,
                            { lock: true },
                        );

                if (verified !== true) {
                    return { eligible: false };
                }

                const suppressionRows =
                    await suppressions.resolveSuppressions(
                        recipient,
                        connection,
                    );

                const preference =
                    await preferenceService
                        .resolveAccountCommunicationPreference(
                            {
                                owner: classification.owner,
                                channel: classification.channel,
                                purpose: classification.purpose,
                                notificationType:
                                    mapping.notificationType,
                            },
                            connection,
                        );

                /*
                 * Authorization here is limited to preparing
                 * a draft from a durable, verified business
                 * event. This does not modify the general
                 * communication delivery authorization policy.
                 */
                return eligibilityPolicy
                    .evaluateCommunicationEligibility({
                        purpose: 'transactional',
                        recipientVerified: true,
                        purposeAuthorized: true,
                        preferenceEnabled:
                            preference.enabled === true,
                        consentDecision:
                            consentConstants.CONSENT_DECISION.UNKNOWN,
                        consentPolicyVersion: null,
                        subscriptionConfirmed: false,
                        suppressions: suppressionRows,
                    });
            },

            async findSchedule(publicId, connection) {
                const [rows] = await connection.execute(
                    `
                    SELECT
                        DATE_FORMAT(
                            created_at,
                            '%Y-%m-%dT%H:%i:%s.%fZ'
                        ) AS scheduledAt,
                        DATE_FORMAT(
                            expires_at,
                            '%Y-%m-%dT%H:%i:%s.%fZ'
                        ) AS expiresAt
                    FROM business_communication_events
                    WHERE public_id = ?
                      AND expires_at > UTC_TIMESTAMP(6)
                    LIMIT 1
                    `,
                    [publicId],
                );

                if (
                    !Array.isArray(rows) ||
                    rows.length > 1
                ) {
                    throw new Error(
                        'Protected communication schedule conflict.',
                    );
                }

                return rows[0] ?? null;
            },

            async resolveTemplate(input, connection) {
                return templateService
                    .resolveCommunicationTemplate(
                        input,
                        connection,
                    );
            },

            async createDraft(input, connection) {
                communicationPolicy.assertCommunicationPublicId(
                    input.publicId,
                );

                return messageService
                    .createProtectedCommunicationDraft(
                        input,
                        connection,
                    );
            },
        });

    return Object.freeze({
        materialize: application.materialize,
        authorize: application.authorize,
        createBusinessDraftPublicId,

        automaticMaterializationEnabled: false,
        providerExecutionEnabled: false,
        externalQueueEnabled: false,
        schedulerEnabled: false,
    });
}