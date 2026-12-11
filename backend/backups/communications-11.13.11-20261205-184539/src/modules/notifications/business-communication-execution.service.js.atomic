import { randomUUID } from 'node:crypto';

import {
    withTransaction,
} from '../../database/transaction.js';

import {
    assertDeliveryActivationAllowed,
    normalizeDeliveryClaimOptions,
    normalizeDeliveryLeaseIdentity,
} from '../../communications/delivery/delivery.policy.js';

import {
    lockProtectedQueueMessage,
    insertProtectedDeliveryJob,
    findDeliveryJobForMessage,
} from '../../communications/delivery/delivery.repository.js';

import {
    assignDeliveryLease,
    lockOwnedDeliveryLease,
} from '../../communications/delivery/delivery.lease.repository.js';

import {
    insertPreparedDispatchRecord,
} from '../../communications/delivery/delivery.dispatch.repository.js';

import {
    markDispatchStarted,
    persistDispatchUncertainty,
    persistConfirmedProviderResult,
} from '../../communications/delivery/delivery.lifecycle.repository.js';

import {
    lockProtectedMessage,
} from '../../communications/messages/message.repository.js';

import {
    openProtectedCommunicationMessage,
} from '../../communications/security/message-protection.service.js';

import {
    renderCommunicationTemplate,
} from '../../communications/rendering/template.renderer.js';

import {
    createTrustedBusinessDraftApplication,
} from './business-communication-draft.composition.js';

import {
    createBusinessDraftPublicId,
} from './business-communication-draft.policy.js';

import {
    normalizeExecutionLimit,
    assertEventMessageAssociation,
    assertProtectedBusinessMessage,
    createBusinessDispatchFingerprint,
    executeCommittedBusinessDispatch,
} from './business-communication-execution.policy.js';

const transactionOptions = Object.freeze({
    isolationLevel: 'READ COMMITTED',
});

const UUID =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function transaction(operation) {
    return withTransaction(
        operation,
        transactionOptions,
    );
}

/*
 * Reproduce the existing deterministic UUIDv8 identity.
 * Fixed SQL only; no caller-provided SQL fragments.
 *
 * The JavaScript identity is independently verified again
 * after reading the matching durable event.
 */
const digest = `
    SHA2(
        CONCAT(
            '["eccomiimos-business-draft-v1","',
            e.public_id,
            '","',
            m.channel,
            '"]'
        ),
        256
    )
`;

const eventAssociation = `
    BINARY m.public_id = BINARY CONCAT(
        SUBSTRING(${digest}, 1, 8),
        '-',
        SUBSTRING(${digest}, 9, 4),
        '-8',
        SUBSTRING(${digest}, 14, 3),
        '-8',
        SUBSTRING(${digest}, 18, 3),
        '-',
        SUBSTRING(${digest}, 21, 12)
    )
`;

async function findEventForMessage(
    messageId,
    connection,
) {
    const [rows] = await connection.execute(
        `
        SELECT
            e.public_id AS eventPublicId,
            m.public_id AS messagePublicId,
            m.channel
        FROM communication_messages m
        INNER JOIN business_communication_events e
            ON e.client_id = m.client_id
        WHERE m.id = ?
          AND m.message_type = 'transactional'
          AND m.administrator_id IS NULL
          AND e.expires_at > UTC_TIMESTAMP(6)
          AND ${eventAssociation}
        LIMIT 2
        `,
        [messageId],
    );

    if (!Array.isArray(rows) || rows.length > 1) {
        throw new Error(
            'Business communication association conflict.',
        );
    }

    if (rows.length === 0) {
        return null;
    }

    assertEventMessageAssociation(rows[0]);

    return rows[0];
}

function providerForChannel(
    channel,
    providerDirectory,
    options,
) {
    const configured = options[channel];

    if (!configured) {
        throw new Error(
            'Communication channel is disabled.',
        );
    }

    return providerDirectory.resolve({
        channel,

        name: channel === 'email'
            ? 'resend'
            : 'africastalking',

        accountKey: configured.accountKey,
    });
}

export async function createBusinessExecutionRuntime({
    secret,
    providerDirectory,
    options,
    executeTransport,
}) {
    if (typeof executeTransport !== 'function') {
        throw new TypeError(
            'Trusted provider transport required.',
        );
    }

    const drafts =
        await createTrustedBusinessDraftApplication({
            secret,
        });

    const channels = ['email', 'sms'].filter(
        channel => options[channel] != null,
    );

    const workerId = `business-delivery:${randomUUID()}`;

    let stopped = false;
    let running = null;
    let cursor = null;

    async function queueEvent(
        eventPublicId,
        channel,
    ) {
        assertDeliveryActivationAllowed();

        return transaction(async connection => {
            const authorization = await drafts.authorize(
                eventPublicId,
                channel,
                connection,
            );

            if (authorization.status !== 'authorized') {
                return 'blocked';
            }

            const messagePublicId =
                createBusinessDraftPublicId(
                    eventPublicId,
                    channel,
                );

            const existing = await lockProtectedMessage(
                messagePublicId,
                connection,
            );

            if (
                existing &&
                (
                    String(existing.metadata.clientId) !==
                        String(authorization.input.clientId) ||
                    existing.metadata.channel !== channel ||
                    existing.metadata.messageType !== 'transactional'
                )
            ) {
                throw new Error(
                    'Existing business message conflict.',
                );
            }

            /*
             * Previously transitioned messages must never
             * be recreated or submitted to the queue again.
             */
            if (
                existing &&
                existing.metadata.status !== 'draft'
            ) {
                return 'already_processed';
            }

            /*
             * The canonical draft service verifies
             * equivalent content on duplicate identities.
             */
            const draft = await drafts.materialize(
                eventPublicId,
                channel,
                connection,
            );

            if (
                draft.status !== 'draft' ||
                draft.messagePublicId !== messagePublicId
            ) {
                return 'blocked';
            }

            const message = await lockProtectedQueueMessage(
                messagePublicId,
                connection,
            );

            if (!message || message.channel !== channel) {
                throw new Error(
                    'Authorized queue message unavailable.',
                );
            }

            const job = await findDeliveryJobForMessage(
                message.internal_id,
                connection,
            );

            if (job) {
                return 'already_processed';
            }

            const inserted = await insertProtectedDeliveryJob(
                message,
                connection,
            );

            if (
                inserted.status !== 'pending' ||
                inserted.messageSynchronized !== true
            ) {
                throw new Error(
                    'Communication queue persistence failed.',
                );
            }

            return 'queued';
        });
    }

    async function queuePass({
        limit = 25,
        signal,
    } = {}) {
        assertDeliveryActivationAllowed();

        limit = normalizeExecutionLimit(limit);

        if (cursor !== null && !UUID.test(cursor)) {
            throw new Error(
                'Invalid business event continuation cursor.',
            );
        }

        const result = {
            examined: 0,
            queued: 0,
            blocked: 0,
            already_processed: 0,
            failed: 0,
        };

        if (!channels.length || stopped || signal?.aborted) {
            return Object.freeze(result);
        }

        const events = await transaction(async connection => {
            const [rows] = await connection.execute(
                `
                SELECT public_id
                FROM business_communication_events
                WHERE expires_at > UTC_TIMESTAMP(6)
                  AND (? IS NULL OR public_id > ?)
                ORDER BY public_id ASC
                LIMIT ?
                `,
                [cursor, cursor, limit],
            );

            if (
                !Array.isArray(rows) ||
                rows.length > limit
            ) {
                throw new Error(
                    'Invalid business communication event batch.',
                );
            }

            return rows;
        });

        for (const event of events) {
            if (stopped || signal?.aborted) {
                break;
            }

            if (!UUID.test(event.public_id)) {
                throw new Error(
                    'Invalid durable business event identity.',
                );
            }

            result.examined++;

            for (const channel of channels) {
                try {
                    const outcome = await queueEvent(
                        event.public_id,
                        channel,
                    );

                    result[outcome]++;
                } catch {
                    result.failed++;
                }
            }

            cursor = event.public_id;
        }

        if (
            !stopped &&
            !signal?.aborted &&
            events.length < limit
        ) {
            cursor = null;
        }

        return Object.freeze({
            ...result,
            continuationAvailable: cursor !== null,
        });
    }

    async function claimOne() {
        assertDeliveryActivationAllowed();

        if (!channels.length) {
            return null;
        }

        const maximumTimeout = Math.max(
            ...channels.map(
                channel => options[channel].timeoutMs,
            ),
        );

        const leaseSeconds =
            Math.ceil(maximumTimeout / 1000) + 60;

        const claimOptions = normalizeDeliveryClaimOptions({
            workerId,
            batchSize: 1,
            leaseSeconds,
        });

        return transaction(async connection => {
            const [rows] = await connection.execute(
                `
                SELECT
                    CAST(j.id AS CHAR) AS internal_id,
                    j.public_id,
                    j.channel,
                    CAST(j.lease_version AS CHAR) AS lease_version
                FROM communication_delivery_jobs j
                INNER JOIN communication_messages m
                    ON m.id = j.message_id
                WHERE j.status = 'pending'
                  AND j.available_at <= UTC_TIMESTAMP(6)
                  AND j.expires_at > UTC_TIMESTAMP(6)
                  AND j.attempt_count = 0
                  AND j.attempt_count < j.max_attempts
                  AND j.lease_token IS NULL
                  AND m.message_type = 'transactional'
                  AND m.administrator_id IS NULL
                  AND m.client_id IS NOT NULL
                  AND m.channel = j.channel
                  AND m.status = 'pending'
                  AND m.sent_at IS NULL
                  AND m.attempt_count = j.attempt_count
                  AND m.max_attempts = j.max_attempts
                  AND m.template_id IS NOT NULL
                  AND m.subject IS NULL
                  AND m.encrypted_payload LIKE 'v1.%'
                  AND BINARY LEFT(m.recipient, 13) = 'protected:v1:'
                  AND m.expires_at > UTC_TIMESTAMP(6)
                  AND (
                      (j.channel = 'email' AND ? = 1)
                      OR
                      (j.channel = 'sms' AND ? = 1)
                  )
                  AND EXISTS (
                      SELECT 1
                      FROM business_communication_events e
                      WHERE e.client_id = m.client_id
                        AND e.expires_at > UTC_TIMESTAMP(6)
                        AND ${eventAssociation}
                  )
                ORDER BY
                    j.priority ASC,
                    j.available_at ASC,
                    j.id ASC
                LIMIT 1
                FOR UPDATE SKIP LOCKED
                `,
                [
                    channels.includes('email') ? 1 : 0,
                    channels.includes('sms') ? 1 : 0,
                ],
            );

            if (!Array.isArray(rows) || rows.length > 1) {
                throw new Error(
                    'Invalid business delivery claim result.',
                );
            }

            if (!rows.length) {
                return null;
            }

            return assignDeliveryLease(
                rows[0],
                claimOptions,
                connection,
            );
        });
    }

    async function prepareClaim(lease) {
        const identity =
            normalizeDeliveryLeaseIdentity(lease);

        return transaction(async connection => {
            const job = await lockOwnedDeliveryLease(
                identity,
                connection,
            );

            if (!job || job.status !== 'leased') {
                return null;
            }

            const association = await findEventForMessage(
                job.message_id,
                connection,
            );

            if (!association) {
                return null;
            }

            if (association.channel !== job.channel) {
                throw new Error(
                    'Delivery channel association mismatch.',
                );
            }

            const authorization = await drafts.authorize(
                association.eventPublicId,
                association.channel,
                connection,
            );

            if (authorization.status !== 'authorized') {
                return null;
            }

            const stored = await lockProtectedMessage(
                association.messagePublicId,
                connection,
            );

            if (
                !stored ||
                stored.metadata.status !== 'pending' ||
                stored.metadata.attemptCount !== 0
            ) {
                return null;
            }

            const envelope = openProtectedCommunicationMessage({
                encryptedPayload: stored.encryptedPayload,
                ...stored.metadata,
            });

            const template = authorization.template;

            const rendered = renderCommunicationTemplate({
                template: {
                    code: template.code,
                    channel: template.channel,
                    locale: template.locale,
                    subjectTemplate: template.subjectTemplate,
                    bodyTemplate: template.bodyTemplate,
                    isActive: template.active,
                },

                variables: authorization.input.variables,
            });

            assertProtectedBusinessMessage({
                authorization,
                metadata: stored.metadata,
                envelope,
                rendered,
            });

            const message = Object.freeze({
                publicId: stored.metadata.publicId,
                channel: stored.metadata.channel,
                messageType: 'transactional',
                recipient: envelope.recipient,
                subject: envelope.subject,
                text: envelope.text,
            });

            const binding = providerForChannel(
                message.channel,
                providerDirectory,
                options,
            );

            const prepared =
                await insertPreparedDispatchRecord(
                    {
                        lease: identity,
                        provider: binding.name,
                        providerAccountKey: binding.accountKey,

                        requestFingerprint:
                            createBusinessDispatchFingerprint({
                                secret,
                                binding,
                                message,
                            }),
                    },
                    job,
                    connection,
                );

            const started = await markDispatchStarted(
                {
                    lease: identity,
                    dispatchPublicId: prepared.publicId,
                },
                connection,
            );

            if (
                started.status !== 'dispatching' ||
                started.dispatchPublicId !== prepared.publicId
            ) {
                throw new Error(
                    'Dispatch commencement was not persisted.',
                );
            }

            /*
             * This context reaches the provider only after
             * the enclosing transaction commits successfully.
             */
            return Object.freeze({
                lease: identity,
                binding,
                message,

                identity: Object.freeze({
                    channel: binding.channel,
                    providerName: binding.name,
                    providerAccountKey: binding.accountKey,
                    dispatchPublicId: prepared.publicId,
                    idempotencyKey: prepared.idempotencyKey,
                }),
            });
        });
    }

    async function processClaim(lease) {
        return executeCommittedBusinessDispatch({
            prepare() {
                return prepareClaim(lease);
            },

            send(context) {
                return executeTransport({
                    binding: context.binding,
                    identity: context.identity,
                    message: context.message,
                });
            },

            persist(context, evidence) {
                return transaction(connection =>
                    persistConfirmedProviderResult(
                        {
                            lease: context.lease,

                            dispatchPublicId:
                                context.identity.dispatchPublicId,

                            provider:
                                context.identity.providerName,

                            providerAccountKey:
                                context.identity.providerAccountKey,

                            idempotencyKey:
                                context.identity.idempotencyKey,

                            outcome: evidence.outcome,
                        },
                        connection,
                    ),
                );
            },

            uncertain(context) {
                return transaction(connection =>
                    persistDispatchUncertainty(
                        {
                            lease: context.lease,

                            dispatchPublicId:
                                context.identity.dispatchPublicId,
                        },
                        connection,
                    ),
                );
            },
        });
    }

    async function deliveryPass({
        limit = 10,
        signal,
    } = {}) {
        assertDeliveryActivationAllowed();

        limit = normalizeExecutionLimit(limit);

        const result = {
            claimed: 0,
            accepted: 0,
            delivered: 0,
            blocked: 0,
            uncertain: 0,
            uncertain_recovery_required: 0,
            failed: 0,
        };

        for (let index = 0; index < limit; index++) {
            if (stopped || signal?.aborted) {
                break;
            }

            const lease = await claimOne();

            if (!lease) {
                break;
            }

            result.claimed++;

            try {
                const outcome = await processClaim(lease);

                result[outcome.status]++;
            } catch {
                /*
                 * Leave unexpected lease failures to the
                 * existing fenced recovery process.
                 * Never resend automatically.
                 */
                result.failed++;
            }
        }

        return Object.freeze(result);
    }

    function run(operation, input) {
        assertDeliveryActivationAllowed();

        if (stopped || running !== null) {
            throw new Error(
                'Communication execution unavailable.',
            );
        }

        const task = Promise.resolve()
            .then(() => operation(input))
            .finally(() => {
                if (running === task) {
                    running = null;
                }
            });

        running = task;

        return task;
    }

    async function stopAccepting() {
        stopped = true;

        if (running) {
            await Promise.allSettled([running]);
        }
    }

    return Object.freeze({
        runQueuePass(input) {
            return run(queuePass, input);
        },

        runDeliveryPass(input) {
            return run(deliveryPass, input);
        },

        stopAccepting,
    });
}