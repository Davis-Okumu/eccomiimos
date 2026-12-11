import { config } from '../../config/env.js';

import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    queryRows,
} from '../../database/query.js';

import {
    AuthenticationError,
    InvalidCredentialsError,
} from '../../errors/authentication.error.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    RateLimitError,
} from '../../errors/rate-limit.error.js';

import {
    verifyPassword,
} from '../../utils/password.utils.js';

import {
    hashToken,
} from '../../utils/token.utils.js';

import {
    lockAccount,
    recordLoginAttempt,
} from '../../modules/auth/auth.repository.js';

import {
    assertAccountAvailable,
} from '../../modules/auth/auth.policy.js';

import {
    lockReauthenticationSession,
    countReauthenticationFailures,
    getReauthenticationLockState,
} from '../../modules/auth/reauthentication.repository.js';

import {
    REAUTHENTICATION_POLICY,
} from '../../modules/auth/reauthentication.policy.js';

import {
    findMfaMethod,
} from '../../modules/auth/mfa.repository.js';

import {
    verifyFreshMfaProof,
} from '../../modules/auth/mfa-proof.service.js';

import {
    lockAccessControl,
} from '../../modules/roles/roles.repository.js';

import {
    listEffectivePermissions,
} from '../../modules/permissions/permissions.repository.js';

import {
    assertAuditContext,
} from '../../modules/audit/audit.context.js';

import {
    recordTrustedAuditEvent,
} from '../../modules/audit/audit.service.js';

import {
    assertPlainRecord,
    assertCommunicationPublicId,
    normalizeCommunicationDatabaseId,
    normalizeCommunicationRecipient,
    assertCommunicationChannel,
} from '../communications.policy.js';

import {
    createPersistentFingerprintService,
} from '../security/fingerprint-key.service.js';

import {
    resolveSuppressionManagementPolicy,
} from './suppression.management.policy.js';

import {
    assertSuppressionScope,
} from './suppression.policy.js';

import {
    persistRecipientSuppression,
} from './suppression.repository.js';

import {
    lockAdministrativeReleaseCandidate,
    persistAdministrativeSuppressionRelease,
} from './suppression.release.repository.js';

import {
    listSuppressionHistory,
} from './suppression.history.repository.js';

const RESOURCE = 'communication_suppressions';

const TRANSACTION_OPTIONS = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

const RELEASE_DENIAL_REASONS = Object.freeze([
    'not_found',
    'release_not_permitted',
    'not_active',
    'provenance_not_verified',
]);

/**
 * Classify the result of an authorized management operation.
 *
 * This function does not establish authorization.
 * It ensures that audit classification agrees with the
 * authoritative repository outcome.
 */
function classifyManagementOutcome(operation, result) {
    if (
        !result ||
        typeof result !== 'object' ||
        Array.isArray(result) ||
        typeof result.changed !== 'boolean'
    ) {
        throw new Error(
            'Invalid suppression management result.',
        );
    }

    assertCommunicationPublicId(
        result.suppressionPublicId,
    );

    switch (operation) {
        case 'inspect': {
            if (
                typeof result.found !== 'boolean' ||
                result.changed !== false
            ) {
                throw new Error(
                    'Invalid suppression inspection result.',
                );
            }

            return Object.freeze({
                action: 'read',
                outcome: 'success',
                severity: 'info',
                resultCode: result.found
                    ? 'FOUND'
                    : 'NOT_FOUND',
            });
        }

        case 'assert': {
            if (
                result.suppressed !== true ||
                result.changed !== true ||
                result.reason !== 'administrative_block'
            ) {
                throw new Error(
                    'Invalid administrative assertion result.',
                );
            }

            return Object.freeze({
                action: 'create',
                outcome: 'success',
                severity: 'info',
                resultCode: 'ASSERTED',
            });
        }

        case 'release': {
            if (result.released === true) {
                if (
                    result.changed !== true ||
                    result.reason !== 'released'
                ) {
                    throw new Error(
                        'Invalid successful release result.',
                    );
                }

                assertCommunicationPublicId(
                    result.historyEventPublicId,
                );

                return Object.freeze({
                    action: 'update',
                    outcome: 'success',
                    severity: 'info',
                    resultCode: 'RELEASED',
                });
            }

            if (
                result.released !== false ||
                result.changed !== false ||
                !RELEASE_DENIAL_REASONS.includes(
                    result.reason,
                )
            ) {
                throw new Error(
                    'Invalid unsuccessful release result.',
                );
            }

            return Object.freeze({
                action: 'update',
                outcome: 'denied',
                severity: 'warning',
                resultCode: result.reason.toUpperCase(),
            });
        }

        default:
            throw new Error(
                'Unsupported suppression management operation.',
            );
    }
}

function normalizeIdentity(auth) {
    if (
        !auth ||
        auth.actorType !== 'admin' ||
        typeof auth.csrfTokenHash !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(auth.csrfTokenHash)
    ) {
        throw new AuthenticationError();
    }

    return Object.freeze({
        actorType: 'admin',

        actorId:
            normalizeCommunicationDatabaseId(
                auth.actorId,
            ),

        actorPublicId:
            assertCommunicationPublicId(
                auth.actorPublicId,
            ),

        sessionId:
            normalizeCommunicationDatabaseId(
                auth.sessionId,
            ),

        sessionPublicId:
            assertCommunicationPublicId(
                auth.sessionPublicId,
            ),

        csrfTokenHash: auth.csrfTokenHash,
    });
}

function normalizeReasonCode(value) {
    if (
        typeof value !== 'string' ||
        !/^[A-Z][A-Z0-9_]{0,99}$/.test(value)
    ) {
        throw new TypeError(
            'A valid management reason code is required.',
        );
    }

    return value;
}

function verifyAuditActor(context, identity) {
    const trusted = assertAuditContext(context);

    if (
        trusted.source !== 'http' ||
        trusted.actorType !== 'admin' ||
        normalizeCommunicationDatabaseId(
            trusted.administratorId,
        ) !== identity.actorId
    ) {
        throw new AuthorizationError();
    }

    return trusted;
}

async function authorizeAdministrator(
    identity,
    operation,
    connection,
) {
    const policy =
        resolveSuppressionManagementPolicy(operation);

    await lockAccessControl(connection);

    const account = await lockAccount(
        'admin',
        identity.actorId,
        connection,
    );

    assertAccountAvailable(account);

    if (
        account.public_id !== identity.actorPublicId ||
        account.status !== 'active' ||
        account.archived_at != null ||
        Number(account.must_change_password) !== 0
    ) {
        throw new AuthorizationError();
    }

    const session =
        await lockReauthenticationSession(
            identity,
            connection,
        );

    if (
        !session ||
        session.public_id !== identity.sessionPublicId
    ) {
        throw new AuthenticationError();
    }

    const lockState =
        await getReauthenticationLockState(
            'admin',
            identity.actorId,
            connection,
        );

    if (
        !lockState ||
        ![null, 0].includes(lockState.locked)
    ) {
        throw new AuthorizationError();
    }

    const method = await findMfaMethod(
        'admin',
        identity.actorId,
        connection,
        { lock: true },
    );

    // Administrative suppression management always
    // requires an MFA-verified administrator session.

    if (
        session.mfa_verified_at == null ||
        !method ||
        Number(method.is_enabled) !== 1 ||
        method.verified_at == null ||
        method.disabled_at != null
    ) {
        throw new AuthorizationError();
    }

    const permissions =
        await listEffectivePermissions(
            'admin',
            identity.actorId,
            connection,
        );

    if (!Array.isArray(permissions)) {
        throw new AuthorizationError();
    }

    const permissionGranted = permissions.some(
        (permission) =>
            permission.resource ===
                policy.permission.resource &&
            permission.action ===
                policy.permission.action &&
            permission.accessScope ===
                policy.permission.scope,
    );

    if (!permissionGranted) {
        throw new AuthorizationError();
    }

    return {
        account,
        method,
        policy,
    };
}

async function recordCredentialFailure(
    identity,
    account,
    auditContext,
    connection,
) {
    const result = await recordLoginAttempt(
        'admin',
        {
            accountId: identity.actorId,

            identifierHash: hashToken(
                `admin:${account.email}`,
                config.security.authCodePepper,
            ),

            ipAddress:
                auditContext.ipAddress ?? null,

            requestId:
                auditContext.requestId ?? null,

            outcome: 'failure',

            failureCode:
                'INVALID_REAUTHENTICATION',
        },
        connection,
    );

    if (result.affectedRows !== 1) {
        throw new Error(
            'Reauthentication failure persistence failed.',
        );
    }

    await recordTrustedAuditEvent(
        auditContext,
        {
            action: 'login_failed',
            resourceType: RESOURCE,
            outcome: 'failure',
            severity: 'warning',

            metadata: {
                reasonCode:
                    'INVALID_REAUTHENTICATION',
            },
        },
        connection,
    );

    return false;
}

async function verifyCredentials(
    identity,
    authorization,
    credentials,
    auditContext,
    connection,
) {
    const failures =
        await countReauthenticationFailures(
            'admin',
            identity.actorId,
            connection,
        );

    if (
        !Number.isSafeInteger(failures) ||
        failures < 0
    ) {
        throw new Error(
            'Invalid reauthentication failure count.',
        );
    }

    if (
        failures >=
            REAUTHENTICATION_POLICY.maximumAttempts
    ) {
        throw new RateLimitError(
            REAUTHENTICATION_POLICY.attemptWindowSeconds,
        );
    }

    const { currentPassword, code } = credentials;

    const validInput =
        typeof currentPassword === 'string' &&
        currentPassword.length > 0 &&
        Buffer.byteLength(
            currentPassword,
            'utf8',
        ) <= 1024 &&
        typeof code === 'string' &&
        /^\d{6}$/.test(code);

    const failure = () =>
        recordCredentialFailure(
            identity,
            authorization.account,
            auditContext,
            connection,
        );

    if (!validInput) {
        return failure();
    }

    const passwordVerified =
        typeof authorization.account.password_hash
            === 'string' &&
        await verifyPassword(
            authorization.account.password_hash,
            currentPassword,
        );

    if (passwordVerified !== true) {
        return failure();
    }

    const mfaVerified =
        await verifyFreshMfaProof({
            auth: identity,
            method: authorization.method,
            code,
            connection,
        });

    if (mfaVerified !== true) {
        return failure();
    }

    return true;
}

export function createSuppressionManagementService({
    secret,
} = {}) {
    const fingerprints =
        createPersistentFingerprintService({
            secret,
        });

    /**
     * Private transaction coordinator.
     *
     * No externally supplied callback is accepted
     * by the exported management operations.
     */
    async function executeManagementOperation(
        {
            auth,
            auditContext,
            operation,
            credentials = null,
            reasonCode = null,
        },
        performOperation,
    ) {
        const identity = normalizeIdentity(auth);

        const trustedAudit =
            verifyAuditActor(
                auditContext,
                identity,
            );

        const policy =
            resolveSuppressionManagementPolicy(
                operation,
            );

        const normalizedReason =
            policy.freshCredentialsRequired
                ? normalizeReasonCode(reasonCode)
                : null;

        const result = await withTransaction(
            async (connection) => {
                const authorization =
                    await authorizeAdministrator(
                        identity,
                        operation,
                        connection,
                    );

                if (
                    policy.freshCredentialsRequired
                ) {
                    const verified =
                        await verifyCredentials(
                            identity,
                            authorization,
                            credentials ?? {},
                            trustedAudit,
                            connection,
                        );

                    if (!verified) {
                        // Commit the failed attempt
                        // before raising the public error.

                        return Object.freeze({
                            authenticated: false,
                        });
                    }
                }

                await fingerprints.assertRegisteredKey(
                    connection,
                );

                const outcome =
                    await performOperation(connection);

                const classification =
                    classifyManagementOutcome(
                        operation,
                        outcome,
                    );

                // Audit and business persistence share
                // the same transaction connection.

                await recordTrustedAuditEvent(
                    trustedAudit,
                    {
                        action: classification.action,

                        resourceType: RESOURCE,

                        resourceId:
                            outcome.suppressionPublicId
                                ?? null,

                        outcome: classification.outcome,
                        severity: classification.severity,

                        metadata: {
                            operationCode:
                                operation.toUpperCase(),

                            reasonCode:
                                normalizedReason ??
                                classification.resultCode,

                            ...(classification.outcome === 'denied'
                                ? {
                                    failureCode:
                                        classification.resultCode,
                                }
                                : {}),

                            affectedCount:
                                outcome.changed === true ? 1 : 0,
                        },
                    },
                    connection,
                );

                return Object.freeze({
                    authenticated: true,
                    data: outcome,
                });
            },
            TRANSACTION_OPTIONS,
        );

        if (result.authenticated !== true) {
            throw new InvalidCredentialsError();
        }

        return result.data;
    }

    async function inspectSuppression(
        input,
        auth,
        auditContext,
    ) {
        assertPlainRecord(input, [
            'suppressionPublicId',
        ]);

        const suppressionPublicId =
            assertCommunicationPublicId(
                input.suppressionPublicId,
            );

        return executeManagementOperation(
            {
                auth,
                auditContext,
                operation: 'inspect',
            },
            async (connection) => {
                const suppression =
                    await lockAdministrativeReleaseCandidate(
                        { suppressionPublicId },
                        connection,
                    );

                if (!suppression) {
                    return Object.freeze({
                        suppressionPublicId,
                        found: false,
                        changed: false,
                    });
                }

                return Object.freeze({
                    suppressionPublicId,
                    found: true,
                    changed: false,
                    channel: suppression.channel,
                    scope: suppression.scope,
                    reason: suppression.reason,
                    source: suppression.source,
                    active: suppression.active,

                    // Classification is not final
                    // release authorization.
                    releaseCandidate:
                        suppression.releaseCandidate,
                });
            },
        );
    }

    async function getSuppressionHistory(
        input,
        auth,
        auditContext,
    ) {
        assertPlainRecord(input, [
            'suppressionPublicId',
            'beforePublicId',
            'limit',
        ]);

        const suppressionPublicId =
            assertCommunicationPublicId(
                input.suppressionPublicId,
            );

        const request = Object.freeze({
            suppressionPublicId,

            ...(input.beforePublicId === undefined
                ? {}
                : {
                    beforePublicId:
                        input.beforePublicId,
                }),

            ...(input.limit === undefined
                ? {}
                : {
                    limit: input.limit,
                }),
        });

        return executeManagementOperation(
            {
                auth,
                auditContext,
                operation: 'inspect',
            },
            async (connection) => {
                const history =
                    await listSuppressionHistory(
                        request,
                        connection,
                    );

                return Object.freeze({
                    suppressionPublicId,
                    found: history !== null,
                    changed: false,
                    history,
                });
            },
        );
    }

    async function assertAdministrativeSuppression(
        input,
        auth,
        auditContext,
    ) {
        assertPlainRecord(input, [
            'channel',
            'recipient',
            'scope',
            'reasonCode',
            'currentPassword',
            'code',
        ]);

        const channel =
            assertCommunicationChannel(
                input.channel,
            );

        if (!['email', 'sms'].includes(channel)) {
            throw new TypeError(
                'Unsupported administrative suppression channel.',
            );
        }

        const recipient =
            normalizeCommunicationRecipient(
                channel,
                input.recipient,
            );

        const scope =
            assertSuppressionScope(input.scope);

        return executeManagementOperation(
            {
                auth,
                auditContext,
                operation: 'assert',
                reasonCode: input.reasonCode,

                credentials: {
                    currentPassword:
                        input.currentPassword,
                    code: input.code,
                },
            },
            async (connection) => {
                const identity =
                    await fingerprints
                        .fingerprintVerifiedRecipient(
                            { channel, recipient },
                            connection,
                        );

                const result =
                    await persistRecipientSuppression(
                        {
                            ...identity,
                            scope,
                            reason:
                                'administrative_block',
                            source: 'administrator',
                        },
                        connection,
                    );

                if (result.suppressed !== true) {
                    throw new Error(
                        'Administrative suppression persistence failed.',
                    );
                }

                const rows = await queryRows(
                    `
                    SELECT public_id
                    FROM communication_suppressions
                    WHERE channel = ?
                      AND recipient_fingerprint = ?
                      AND fingerprint_version = ?
                      AND suppression_scope = ?
                      AND reason_code =
                          'administrative_block'
                    LIMIT 1
                    FOR UPDATE
                    `,
                    [
                        identity.channel,
                        identity.fingerprint,
                        identity.fingerprintVersion,
                        scope,
                    ],
                    connection,
                );

                if (rows.length !== 1) {
                    throw new Error(
                        'Administrative suppression identity unavailable.',
                    );
                }

                return Object.freeze({
                    suppressionPublicId:
                        assertCommunicationPublicId(
                            rows[0].public_id,
                        ),

                    suppressed: true,
                    changed: true,
                    channel,
                    scope,
                    reason:
                        'administrative_block',
                });
            },
        );
    }

    async function releaseAdministrativeSuppression(
        input,
        auth,
        auditContext,
    ) {
        assertPlainRecord(input, [
            'suppressionPublicId',
            'reasonCode',
            'currentPassword',
            'code',
        ]);

        const suppressionPublicId =
            assertCommunicationPublicId(
                input.suppressionPublicId,
            );

        return executeManagementOperation(
            {
                auth,
                auditContext,
                operation: 'release',
                reasonCode: input.reasonCode,

                credentials: {
                    currentPassword:
                        input.currentPassword,
                    code: input.code,
                },
            },
            async (connection) => {
                const result =
                    await persistAdministrativeSuppressionRelease(
                        { suppressionPublicId },
                        connection,
                    );

                return Object.freeze({
                    ...result,
                    suppressionPublicId,
                });
            },
        );
    }

    function getCapabilities() {
        return Object.freeze({
            administratorOnly: true,
            sharedRbacSerialization: true,
            freshPermissionResolution: true,
            currentSessionVerification: true,
            passwordReauthentication: true,
            freshTotpVerification: true,
            persistentCredentialFailures: true,
            readCommittedIsolation: true,
            persistentFingerprintVerification: true,
            transactionalAudit: true,
            suppressionInspection: true,
            historyRetrieval: true,
            administrativeAssertion: true,
            controlledAdministrativeRelease: true,
            operationSpecificAuditActions: true,
            unsuccessfulReleaseAuditClassification: true,
            strictManagementResultValidation: true,
            boundedHistoryPagination: true,

            runtimeVerified: false,
            httpActivationReady: false,
            automaticRelease: false,
            providerRelease: false,
            recipientRelease: false,
            deliveryActivationReady: false,
        });
    }

    return Object.freeze({
        inspectSuppression,
        getSuppressionHistory,
        assertAdministrativeSuppression,
        releaseAdministrativeSuppression,
        getCapabilities,
    });
}
