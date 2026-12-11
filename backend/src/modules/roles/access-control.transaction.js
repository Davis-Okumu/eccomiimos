import {
    initializeTemplateMutationCompletion,
    assertTemplateMutationCompletion,
    clearTemplateMutationCompletion,
} from '../../communications/admin/communications.template-mutation.completion.js';

import {
    assertAccessControlAuditCompleted,
} from './access-control.audit.js';

import {
    verifyAccessControlCredentials,
    consumeAccessControlCredentialProof,
} from './access-control.reauthentication.js';

import {
    InvalidCredentialsError,
} from '../../errors/authentication.error.js';

import {
    RateLimitError,
} from '../../errors/rate-limit.error.js';

import {
    assertCurrentAdministratorAccount,
    assertCurrentAdministratorSession,
    assertFreshManagementAuthority,
} from './access-control.authorization.js';

import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    AuthenticationError,
} from '../../errors/authentication.error.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    ROLE_SCOPE,
    assertRoleScope,
    assertAdministratorActor,
    assertDatabaseIdentity,
    assertMutationReason,
    assertSuperAdminRoleAuthority,
    assertSuperAdminContinuity,
} from './roles.policy.js';

import {
    lockAccessControl,
    listEffectiveAccountRoles,
    countActivePermanentSuperAdministrators,
} from './roles.repository.js';

import {
    listEffectivePermissions,
} from '../permissions/permissions.repository.js';

import {
    assertManagementPermission,
} from '../permissions/permissions.policy.js';

import {
    lockAccount,
} from '../auth/auth.repository.js';

import {
    assertAccountAvailable,
} from '../auth/auth.policy.js';

import {
    lockReauthenticationSession,
    getReauthenticationLockState,
} from '../auth/reauthentication.repository.js';

import {
    findMfaMethod,
} from '../auth/mfa.repository.js';

import {
    config,
} from '../../config/env.js';

/**
 * Shared access-control transaction infrastructure.
 *
 * This module is internal infrastructure.
 * Controllers must not invoke it directly.
 *
 * All access-control mutation services must acquire
 * the serialization lock before account, session,
 * role, permission or assignment locks.
 */

export const ACCESS_CONTROL_TRANSACTION_POLICY =
    Object.freeze({
        isolationLevel:
            TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,

        automaticRetry: false,

        requireCurrentSession: true,

        requireCurrentPermissions: true,

        requireMutationReason: true,

        requireAdministratorActor: true,

        requireFreshCredentialProof: true,

        requireSuperAdminForAdminScope: true,

        requirePermanentSuperAdminContinuity: true,

        requireScopedCustomerManagement: true,
    });

export const ACCESS_CONTROL_LOCK_ORDER =
    Object.freeze([
        'access_control_serialization',
        'administrator_account',
        'administrator_session',
        'administrator_mfa_method',
        'target_accounts',
        'target_roles',
        'target_permissions',
        'target_assignments',
        'history',
        'audit',
    ]);

const activeContexts = new WeakSet();

/**
 * Only this coordinator can issue authorized mutation
 * contexts. Public properties alone cannot grant authority.
 */
const authorizedMutationContexts = new WeakSet();

const managementResources = new Set([
    'roles',
    'permissions',
    'administrators',
    'clients',
]);

function normalizeRequestId(requestId) {
    if (requestId == null) {
        return null;
    }

    if (
        typeof requestId !== 'string'
        || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            requestId,
        )
    ) {
        throw new TypeError(
            'Invalid request identifier.',
        );
    }

    return requestId.toLowerCase();
}

function normalizeRequiredPermissions(
    requiredPermissions,
) {
    if (
        !Array.isArray(requiredPermissions)
        || requiredPermissions.length < 1
        || requiredPermissions.length > 10
    ) {
        throw new AuthorizationError();
    }

    const normalized = [];
    const seen = new Set();

    for (const entry of requiredPermissions) {
        if (
            !entry
            || !managementResources.has(entry.resource)
            || !['manage', 'update'].includes(entry.action)
        ) {
            throw new AuthorizationError();
        }

        const key =
            `${entry.resource}:${entry.action}`;

        if (seen.has(key)) {
            throw new AuthorizationError();
        }

        seen.add(key);

        normalized.push(
            Object.freeze({
                resource: entry.resource,
                action: entry.action,
            }),
        );
    }

    return Object.freeze(normalized);
}

function assertSessionContext(auth) {
    assertAdministratorActor(auth);

    if (
        typeof auth.csrfTokenHash !== 'string'
        || !/^[a-f0-9]{64}$/i.test(auth.csrfTokenHash)
    ) {
        throw new AuthenticationError();
    }

    return Object.freeze({
        actorType: ROLE_SCOPE.ADMIN,
        actorId: assertDatabaseIdentity(auth.actorId),
        sessionId: assertDatabaseIdentity(auth.sessionId),
        csrfTokenHash: auth.csrfTokenHash,
    });
}

function freezeRoles(roles) {
    if (!Array.isArray(roles)) {
        throw new AuthorizationError();
    }

    return Object.freeze(
        roles.map((role) =>
            Object.freeze({
                id: assertDatabaseIdentity(role.id),
                public_id: role.public_id,
                role_scope: role.role_scope,
                code: role.code,
                name: role.name,
                is_system: role.is_system,
                is_active: role.is_active,
                archived_at: role.archived_at,
            }),
        ),
    );
}

function freezePermissions(permissions) {
    if (!Array.isArray(permissions)) {
        throw new AuthorizationError();
    }

    return Object.freeze(
        permissions.map((permission) =>
            Object.freeze({
                code: permission.code,
                resource: permission.resource,
                action: permission.action,
                accessScope: permission.accessScope,
            }),
        ),
    );
}

/**
 * Verify that a context was issued by this module
 * and is still inside its originating transaction.
 */
export function assertAccessControlContext(context) {
    if (
        !context
        || typeof context !== 'object'
        || !activeContexts.has(context)
    ) {
        throw new AuthorizationError();
    }

    return context;
}

/**
 * Obtain the transaction connection only from
 * an active access-control context.
 */
export function getAccessControlConnection(context) {
    assertAccessControlContext(context);

    return context.connection;
}

/**
 * Recheck a management permission against the
 * transaction-derived administrator identity.
 */
export function requireAccessControlPermission(
    context,
    resource,
    action = 'manage',
) {
    assertAccessControlContext(context);

    return assertManagementPermission(
        context.auth,
        context.effectivePermissions,
        resource,
        action,
    );
}

/**
 * Execute an internal preparation operation within the
 * shared access-control transaction.
 *
 * Preparation contexts never grant role or permission
 * mutation authority.
 *
 * Direct preparation callbacks must remain read-only.
 * The internal mutation coordinator additionally uses
 * this boundary for credential attempt persistence,
 * MFA counter consumption and authorized mutations.
 *
 * All role and permission mutation services must use
 * withAccessControlMutation instead.
 *
 * Internal-only preparation boundary.
 * External services cannot invoke this function.
 * Only withAccessControlMutation may use this boundary.
 */
async function withAccessControlPreparation(
    {
        auth,
        targetScope,
        reason,
        requestId = null,
        requiredPermissions,
    },
    prepareOperation,
) {
    const identity = assertSessionContext(auth);

    const scope = assertRoleScope(targetScope);

    const mutationReason =
        assertMutationReason(reason);

    const normalizedRequestId =
        normalizeRequestId(requestId);

    const permissionsRequired =
        normalizeRequiredPermissions(
            requiredPermissions,
        );

    if (typeof prepareOperation !== 'function') {
        throw new TypeError(
            'Access-control preparation callback required.',
        );
    }

    return withTransaction(
        async (connection) => {
            // Lock order must begin with the shared
            // access-control serialization row.
            await lockAccessControl(connection);

            const account = await lockAccount(
                ROLE_SCOPE.ADMIN,
                identity.actorId,
                connection,
            );

            assertAccountAvailable(account);

            await assertCurrentAdministratorAccount(
                identity,
                account,
                connection,
            );

            const session =
                await lockReauthenticationSession(
                    identity,
                    connection,
                );

            assertCurrentAdministratorSession(
                identity,
                session,
            );

            const lockState =
                await getReauthenticationLockState(
                    ROLE_SCOPE.ADMIN,
                    identity.actorId,
                    connection,
                );

            if (
                !lockState
                || Number(lockState.locked ?? 0) === 1
            ) {
                throw new AuthorizationError();
            }

            if (
                Number(account.must_change_password) === 1
            ) {
                throw new AuthorizationError();
            }

            const method = await findMfaMethod(
                ROLE_SCOPE.ADMIN,
                identity.actorId,
                connection,
                { lock: true },
            );

            const mfaEnabled =
                Number(method?.is_enabled ?? 0) === 1;

            const mfaRequired =
                config.auth.admin.mfaRequired
                || Number(account.mfa_required) === 1
                || mfaEnabled;

            if (
                mfaRequired
                && (
                    !mfaEnabled
                    || session.mfa_verified_at == null
                )
            ) {
                throw new AuthorizationError();
            }

            const effectiveRoles = freezeRoles(
                await listEffectiveAccountRoles(
                    ROLE_SCOPE.ADMIN,
                    identity.actorId,
                    connection,
                ),
            );

            const effectivePermissions =
                freezePermissions(
                    await listEffectivePermissions(
                        ROLE_SCOPE.ADMIN,
                        identity.actorId,
                        connection,
                    ),
                );

            const verifiedAuth = Object.freeze({
                actorType: ROLE_SCOPE.ADMIN,
                actorId: identity.actorId,
                actorPublicId: account.public_id,
                sessionId: identity.sessionId,
                sessionPublicId: session.public_id,
                csrfTokenHash: identity.csrfTokenHash,
                mfaVerified:
                    session.mfa_verified_at != null,
                mfaRequired,
                emailVerified:
                    account.email_verified_at != null,
                mustChangePassword: false,
                permissions: effectivePermissions,
            });

            assertFreshManagementAuthority({
                auth: verifiedAuth,
                targetScope: scope,
                effectiveRoles,
                effectivePermissions,
                requiredPermissions: permissionsRequired,
            });

            // Administrator-scope privilege changes
            // require current super-administrator authority.
            //
            // This restriction supplements, rather than
            // replaces, the exact permission checks above.
            if (scope === ROLE_SCOPE.ADMIN) {
                assertSuperAdminRoleAuthority(
                    effectiveRoles,
                );
            }

            // Customer access remains delegable to
            // administrators holding the required permissions.
            if (scope === ROLE_SCOPE.CLIENT) {
                assertManagementPermission(
                    verifiedAuth,
                    effectivePermissions,
                    'roles',
                    'manage',
                );
            }

            const context = Object.freeze({
                connection,
                auth: verifiedAuth,
                targetScope: scope,
                reason: mutationReason,
                requestId: normalizedRequestId,
                effectiveRoles,
                effectivePermissions,
                credentialProofVerified: false,
                mutationAuthorized: false,
            });

            activeContexts.add(context);

            try {
                return await prepareOperation(context);
            } finally {
                activeContexts.delete(context);
            }
        },
        {
            isolationLevel:
                ACCESS_CONTROL_TRANSACTION_POLICY
                    .isolationLevel,
        },
    );
}

/**
 * Require a live, coordinator-issued mutation context.
 */
export function assertAccessControlMutationAuthorized(
    context,
) {
    assertAccessControlContext(context);

    if (
        !authorizedMutationContexts.has(context)
        || context.credentialProofVerified !== true
        || context.mutationAuthorized !== true
    ) {
        throw new AuthorizationError();
    }

    return context;
}

/**
 * Execute a privileged access-control mutation.
 *
 * The operation must use the supplied transaction
 * connection for all persistence, history and audit work.
 *
 * The callback is internal application code and must not
 * be supplied by an HTTP request or external caller.
 *
 * Credential failures are committed before an authentication
 * error is raised outside the database transaction.
 *
 * Mutation errors propagate through the transaction and
 * cause rollback, including rollback of the consumed MFA
 * counter.
 */
export async function withAccessControlMutation(
    {
        auth,
        targetScope,
        reason,
        requestId = null,
        requiredPermissions,
        currentPassword,
        code,
    } = {},
    performMutation,
) {
    if (typeof performMutation !== 'function') {
        throw new TypeError(
            'Access-control mutation callback required.',
        );
    }

    const outcome = await withAccessControlPreparation(
        {
            auth,
            targetScope,
            reason,
            requestId,
            requiredPermissions,
        },
        async (preparationContext) => {
            assertAccessControlContext(
                preparationContext,
            );

            const credentialResult =
                await verifyAccessControlCredentials(
                    preparationContext,
                    {
                        auth,
                        currentPassword,
                        code,
                    },
                );

            if (
                !credentialResult
                || typeof credentialResult.verified
                    !== 'boolean'
            ) {
                throw new AuthorizationError();
            }

            if (credentialResult.verified === false) {
                if (
                    ![
                        'INVALID_REAUTHENTICATION',
                        'REAUTHENTICATION_RATE_LIMITED',
                    ].includes(credentialResult.reason)
                ) {
                    throw new AuthorizationError();
                }

                // Returning this outcome allows the
                // originating transaction to commit
                // recorded authentication failures.

                return Object.freeze({
                    kind: 'credential_failure',
                    reason: credentialResult.reason,
                    retryAfter:
                        credentialResult.retryAfter ?? null,
                });
            }

            consumeAccessControlCredentialProof(
                preparationContext,
                credentialResult.proof,
            );

            const mutationContext = Object.freeze({
                connection:
                    getAccessControlConnection(
                        preparationContext,
                    ),

                auth: preparationContext.auth,

                targetScope:
                    preparationContext.targetScope,

                reason: preparationContext.reason,

                requestId:
                    preparationContext.requestId,

                effectiveRoles:
                    preparationContext.effectiveRoles,

                effectivePermissions:
                    preparationContext.effectivePermissions,

                credentialProofVerified: true,

                mutationAuthorized: true,
            });

            activeContexts.add(mutationContext);

            authorizedMutationContexts.add(
                mutationContext,
            );

            try {
                assertAccessControlMutationAuthorized(
                    mutationContext,
                );

                const result = await performMutation(
                    mutationContext,
                );

                // Verify the resulting database state
                // before permitting the transaction to commit.
                //
                // The shared serialization lock remains
                // held throughout this operation.
                if (
                    mutationContext.targetScope
                        === ROLE_SCOPE.ADMIN
                ) {
                    const remainingSuperAdministrators =
                        await countActivePermanentSuperAdministrators(
                            getAccessControlConnection(
                                mutationContext,
                            ),
                        );

                    assertSuperAdminContinuity(
                        remainingSuperAdministrators,
                    );
                }

                assertAccessControlAuditCompleted(
                    mutationContext,
                );

                return Object.freeze({
                    kind: 'mutation_success',
                    result,
                });
            } finally {
                authorizedMutationContexts.delete(
                    mutationContext,
                );

                activeContexts.delete(mutationContext);
            }
        },
    );

    // The originating transaction has completed.
    // Authentication errors raised here cannot roll back
    // a successfully committed failed-attempt record.

    if (outcome?.kind === 'credential_failure') {
        if (
            outcome.reason
                === 'REAUTHENTICATION_RATE_LIMITED'
        ) {
            const retryAfter =
                Number.isSafeInteger(outcome.retryAfter)
                && outcome.retryAfter > 0
                    ? outcome.retryAfter
                    : 600;

            throw new RateLimitError(retryAfter);
        }

        throw new InvalidCredentialsError();
    }

    if (outcome?.kind !== 'mutation_success') {
        throw new AuthorizationError();
    }

    return outcome.result;
}

/**
 * Communications template mutation transaction boundary.
 *
 * This boundary does not grant role-mutation authority.
 * Its callback is internal application code.
 *
 * All successful mutations must retain their domain-specific
 * authorization, credential and audit requirements.
 */
export async function withCommunicationsTemplateMutationTransaction(
    {
        auth,
        operation,
        targetScope,
        reason,
        requestId = null,
    } = {},
    performOperation,
) {
    const allowedOperations = Object.freeze([
        'create',
        'update',
        'activate',
        'deactivate',
    ]);

    if (
        !allowedOperations.includes(operation) ||
        typeof targetScope !== 'string' ||
        !targetScope.startsWith(
            `communication_templates:${operation}:`,
        ) ||
        targetScope.length > 1024 ||
        targetScope.length <=
            `communication_templates:${operation}:`.length ||
        /[\u0000-\u001f\u007f]/u.test(targetScope) ||
        typeof performOperation !== 'function'
    ) {
        throw new AuthorizationError();
    }

    const identity = assertSessionContext(auth);

    if (
        typeof auth.csrfTokenHash !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(auth.csrfTokenHash)
    ) {
        throw new AuthorizationError();
    }

    const mutationReason =
        assertMutationReason(reason);

    const normalizedRequestId =
        normalizeRequestId(requestId);

    return withTransaction(
        async (connection) => {
            await lockAccessControl(connection);

            const account = await lockAccount(
                ROLE_SCOPE.ADMIN,
                identity.actorId,
                connection,
            );

            assertAccountAvailable(account);

            await assertCurrentAdministratorAccount(
                identity,
                account,
                connection,
            );

            const session =
                await lockReauthenticationSession(
                    identity,
                    connection,
                );

            assertCurrentAdministratorSession(
                identity,
                session,
            );

            const lockState =
                await getReauthenticationLockState(
                    ROLE_SCOPE.ADMIN,
                    identity.actorId,
                    connection,
                );

            if (
                !lockState ||
                Number(lockState.locked ?? 0) === 1 ||
                Number(account.must_change_password) === 1
            ) {
                throw new AuthorizationError();
            }

            const method = await findMfaMethod(
                ROLE_SCOPE.ADMIN,
                identity.actorId,
                connection,
                { lock: true },
            );

            if (
                Number(method?.is_enabled ?? 0) !== 1 ||
                session.mfa_verified_at == null
            ) {
                throw new AuthorizationError();
            }

            const effectiveRoles = freezeRoles(
                await listEffectiveAccountRoles(
                    ROLE_SCOPE.ADMIN,
                    identity.actorId,
                    connection,
                ),
            );

            const effectivePermissions =
                freezePermissions(
                    await listEffectivePermissions(
                        ROLE_SCOPE.ADMIN,
                        identity.actorId,
                        connection,
                    ),
                );

            const permitted = effectivePermissions.some(
                (permission) =>
                    permission.resource ===
                        'communication_templates' &&
                    permission.action === operation &&
                    permission.accessScope === 'all',
            );

            if (!permitted) {
                throw new AuthorizationError();
            }

            const verifiedAuth = Object.freeze({
                actorType: ROLE_SCOPE.ADMIN,
                actorId: identity.actorId,
                actorPublicId: account.public_id,
                sessionId: identity.sessionId,
                sessionPublicId: session.public_id,
                csrfTokenHash: auth.csrfTokenHash,
                mfaVerified: true,
                mfaRequired: true,
                emailVerified:
                    account.email_verified_at != null,
                mustChangePassword: false,
                permissions: effectivePermissions,
            });

            const context = Object.freeze({
                connection,
                auth: verifiedAuth,
                targetScope,
                reason: mutationReason,
                requestId: normalizedRequestId,
                effectiveRoles,
                effectivePermissions,
                credentialProofVerified: false,
                mutationAuthorized: false,
                domain: 'communication_templates',
                operation,
            });

            activeContexts.add(context);

            try {
                initializeTemplateMutationCompletion(context);

                const outcome =
                    await performOperation(context);

                if (
                    !outcome ||
                    typeof outcome.success !== 'boolean'
                ) {
                    throw new AuthorizationError();
                }

                if (
                    outcome.success === false &&
                    outcome.reason !==
                        'credential_verification_failed'
                ) {
                    throw new AuthorizationError();
                }

                assertTemplateMutationCompletion(
                    context,
                    outcome,
                );

                return outcome;
            } finally {
                clearTemplateMutationCompletion(context);
                activeContexts.delete(context);
            }
        },
        {
            isolationLevel:
                ACCESS_CONTROL_TRANSACTION_POLICY
                    .isolationLevel,
        },
    );
}
