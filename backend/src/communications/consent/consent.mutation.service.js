import {
    CONSENT_DECISION,
    CONSENT_SOURCE,
    CONSENT_POLICY_VERSION,
} from './consent.constants.js';

import {
    assertConsentPurpose,
} from './consent.policy.js';

import {
    appendRecipientConsent,
    findLatestRecipientConsent,
} from './consent.repository.js';

import {
    assertCurrentConsentSession,
} from './consent.session.service.js';

import {
    findAccountRecipient,
} from '../preferences/preference.repository.js';

import {
    createPersistentFingerprintService,
} from '../security/fingerprint-key.service.js';

import {
    assertFingerprintSecret,
} from '../security/fingerprint-key.policy.js';

import {
    assertCommunicationChannel,
    assertPlainRecord,
} from '../communications.policy.js';

import {
    listActiveRecipientSuppressions,
} from '../suppressions/suppression.repository.js';

import {
    assertAuditContext,
} from '../../modules/audit/audit.context.js';

import {
    recordTrustedAuditEvent,
} from '../../modules/audit/audit.service.js';

import {
    withTransaction,
} from '../../database/transaction.js';

import {
    AuthorizationError,
} from '../../errors/index.js';

const ACCOUNT_CONSENT_CHANNELS = Object.freeze([
    'email',
    'sms',
]);

const ACCOUNT_CONSENT_PURPOSES = Object.freeze([
    'marketing',
    'reminder',
]);

function normalizeMutation(input) {
    assertPlainRecord(input, [
        'channel',
        'purpose',
        'decision',
    ]);

    const channel = assertCommunicationChannel(
        input.channel,
    );

    if (!ACCOUNT_CONSENT_CHANNELS.includes(channel)) {
        throw new TypeError(
            'Unsupported account consent channel.',
        );
    }

    const purpose = assertConsentPurpose(
        input.purpose,
    );

    if (!ACCOUNT_CONSENT_PURPOSES.includes(purpose)) {
        throw new TypeError(
            'Consent purpose requires a dedicated workflow.',
        );
    }

    if (
        input.decision !== CONSENT_DECISION.OPTED_IN &&
        input.decision !== CONSENT_DECISION.OPTED_OUT
    ) {
        throw new TypeError(
            'Invalid account consent decision.',
        );
    }

    return Object.freeze({
        channel,
        purpose,
        decision: input.decision,
    });
}

function requireTransaction(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.commit !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'Transaction connection is required.',
        );
    }
}

function assertMatchingAuditContext(context, owner) {
    const trusted = assertAuditContext(context);

    const actorId =
        owner.ownerType === 'admin'
            ? trusted.administratorId
            : trusted.clientId;

    if (
        trusted.source !== 'http' ||
        trusted.actorType !== owner.ownerType ||
        String(actorId) !== owner.ownerId
    ) {
        throw new AuthorizationError();
    }

    return trusted;
}

function hasBlockingSuppression(
    suppressions,
    purpose,
) {
    if (!Array.isArray(suppressions)) {
        throw new Error(
            'Invalid recipient suppression state.',
        );
    }

    return suppressions.some((suppression) => {
        if (
            !suppression ||
            !['all', 'marketing'].includes(
                suppression.scope,
            )
        ) {
            throw new Error(
                'Invalid recipient suppression scope.',
            );
        }

        return (
            suppression.scope === 'all' ||
            (
                suppression.scope === 'marketing' &&
                purpose === 'marketing'
            )
        );
    });
}

export function createAccountConsentMutationService({
    secret,
}) {
    const fingerprints =
        createPersistentFingerprintService({
            secret: assertFingerprintSecret(secret),
        });

    async function resolveMutationState(
        request,
        auth,
        connection,
    ) {
        requireTransaction(connection);

        const { owner } =
            await assertCurrentConsentSession(
                auth,
                connection,
            );

        const recipient = await findAccountRecipient(
            {
                owner,
                channel: request.channel,
            },
            connection,
            {
                lock: true,
            },
        );

        if (
            !recipient ||
            recipient.verified !== true
        ) {
            throw new AuthorizationError();
        }

        const identity =
            await fingerprints.fingerprintVerifiedRecipient(
                {
                    channel: request.channel,
                    recipient: recipient.recipient,
                },
                connection,
            );

        const consentIdentity = Object.freeze({
            owner,
            purpose: request.purpose,
            ...identity,
        });

        const existing =
            await findLatestRecipientConsent(
                consentIdentity,
                connection,
            );

        const suppressions =
            await listActiveRecipientSuppressions(
                identity,
                connection,
            );

        return {
            owner,
            identity,
            consentIdentity,
            existing,
            suppressions,
        };
    }

    /**
     * Inspect consent without exposing the recipient,
     * fingerprint, account ID or secret.
     */
    async function prepareAccountConsent(
        input,
        auth,
        connection,
    ) {
        const request = normalizeMutation(input);

        const state = await resolveMutationState(
            request,
            auth,
            connection,
        );

        const blocked = hasBlockingSuppression(
            state.suppressions,
            request.purpose,
        );

        return Object.freeze({
            channel: request.channel,
            purpose: request.purpose,
            requestedDecision: request.decision,
            currentDecision: state.existing.decision,
            currentPolicyVersion:
                state.existing.policyVersion,
            recipientVerified: true,
            suppressionActive: blocked,
            mutationAllowed:
                request.decision ===
                    CONSENT_DECISION.OPTED_OUT ||
                !blocked,
        });
    }

    /**
     * Own-account consent mutation.
     *
     * Owns its database transaction. The caller must provide
     * authentication and audit context from trusted middleware.
     *
     * No caller-selected owner, recipient, fingerprint,
     * policy version or consent source is accepted.
     */
    async function recordAccountConsent(
        input,
        auth,
        auditContext,
    ) {
        const request = normalizeMutation(input);

        return withTransaction(async (connection) => {
            const state = await resolveMutationState(
                request,
                auth,
                connection,
            );

            const trustedAudit =
                assertMatchingAuditContext(
                    auditContext,
                    state.owner,
                );

            const blocked = hasBlockingSuppression(
                state.suppressions,
                request.purpose,
            );

            if (
                request.decision ===
                    CONSENT_DECISION.OPTED_IN &&
                blocked
            ) {
                // A new opt-in cannot silently override
                // an existing recipient suppression.
                throw new AuthorizationError();
            }

            const unchanged =
                state.existing.decision ===
                    request.decision &&
                state.existing.policyVersion ===
                    CONSENT_POLICY_VERSION;

            let consentPublicId = null;

            if (!unchanged) {
                const persisted =
                    await appendRecipientConsent(
                        {
                            ...state.consentIdentity,
                            decision: request.decision,
                            source:
                                CONSENT_SOURCE.ACCOUNT_PREFERENCES,
                        },
                        connection,
                    );

                if (
                    !persisted ||
                    persisted.decision !== request.decision ||
                    typeof persisted.publicId !== 'string'
                ) {
                    throw new Error(
                        'Consent persistence failed.',
                    );
                }

                consentPublicId = persisted.publicId;
            }

            // Account consent is scoped to the verified owner,
            // recipient, channel and purpose.
            //
            // An account preference withdrawal must not create
            // a recipient-wide suppression affecting other
            // accounts or independent newsletter subscriptions.
            //
            // Existing global restrictions remain untouched.
            const suppressionCreated = false;

            // Mandatory audit insertion. Any thrown error
            // causes the consent and suppression transaction
            // to roll back.
            await recordTrustedAuditEvent(
                trustedAudit,
                {
                    action: 'update',
                    resourceType: 'communication_consent',
                    resourceId: consentPublicId,
                    outcome: 'success',
                    severity: 'info',
                    metadata: {
                        channel: request.channel,
                        purpose: request.purpose,
                        decision: request.decision,
                        policyVersion:
                            CONSENT_POLICY_VERSION,
                        changed: !unchanged,
                        suppressionCreated,
                    },
                },
                connection,
            );

            return Object.freeze({
                channel: request.channel,
                purpose: request.purpose,
                decision: request.decision,
                policyVersion:
                    CONSENT_POLICY_VERSION,
                changed: !unchanged,
                suppressionCreated,
            });
        }, {
            isolationLevel: 'READ COMMITTED',
        });
    }

    async function withdrawAccountConsent(
        input,
        auth,
        auditContext,
    ) {
        assertPlainRecord(input, [
            'channel',
            'purpose',
        ]);

        return recordAccountConsent(
            {
                channel: input.channel,
                purpose: input.purpose,
                decision: CONSENT_DECISION.OPTED_OUT,
            },
            auth,
            auditContext,
        );
    }

    function getCapabilities() {
        return Object.freeze({
            strictMutationPayload: true,
            authenticatedOwnerResolution: true,
            verifiedRecipientResolution: true,
            accountRowLockRequested: true,
            sessionRevalidationReady: true,
            persistentFingerprintVerification: true,
            currentConsentLookup: true,
            mandatoryAuditReady: true,
            suppressionIntegrationReady: true,
            accountScopedWithdrawal: true,
            recipientWideWithdrawal: false,
            renewedConsentSupported: true,
            existingGlobalRestrictionsPreserved: true,
            duplicateDecisionPrevention: true,
            transactionOwnedMutation: true,
            explicitReadCommittedIsolation: true,
            callerSelectedRecipient: false,
            callerSelectedOwner: false,
            callerSelectedConsentSource: false,
            automaticSuppressionRelease: false,
            newsletterMutationEnabled: false,
            administratorCrossAccountMutation: false,
            mutationEnabled: true,
            deliveryEnabled: false,
        });
    }

    return Object.freeze({
        prepareAccountConsent,
        recordAccountConsent,
        withdrawAccountConsent,
        getCapabilities,
    });
}
