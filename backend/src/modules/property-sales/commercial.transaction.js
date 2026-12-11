import {
    AsyncLocalStorage,
} from 'node:async_hooks';

import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    lockAccessControl,
} from '../roles/roles.repository.js';

import {
    AuthorizationError,
} from '../../errors/index.js';

const transactionScope = new AsyncLocalStorage();
const activeTransactions = new WeakSet();

export const COMMERCIAL_TRANSACTION_POLICY =
    Object.freeze({
        isolationLevel:
            TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,

        automaticRetry: false,
        requireAccessControlSerialization: true,
        requireOriginatingConnection: true,
        allowNestedTransactions: false,
        activationReady: false,
    });

export const COMMERCIAL_TRANSACTION_LOCK_ORDER =
    Object.freeze([
        'access_control_serialization',
        'administrator_account',
        'administrator_session',
        'administrator_mfa_method',
        'property',
        'commercial_resource',
        'commercial_terms',
        'payment',
        'payment_allocations',
        'payment_refunds',
        'authorization_proof',
        'commercial_history',
        'audit',
    ]);

function assertConnection(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'Explicit commercial transaction required.',
        );
    }
}

export function assertCommercialTransaction(
    connection,
) {
    assertConnection(connection);

    const scope = transactionScope.getStore();

    if (
        !scope ||
        scope.active !== true ||
        scope.connection !== connection ||
        !activeTransactions.has(connection)
    ) {
        throw new AuthorizationError();
    }

    return connection;
}

export async function withCommercialTransaction(
    performOperation,
) {
    if (typeof performOperation !== 'function') {
        throw new TypeError(
            'Internal commercial operation required.',
        );
    }

    if (transactionScope.getStore()) {
        throw new Error(
            'Nested commercial transaction prohibited.',
        );
    }

    const scope = {
        connection: null,
        active: false,
    };

    return transactionScope.run(
        scope,
        async () => withTransaction(
            async connection => {
                assertConnection(connection);

                if (
                    scope.connection !== null ||
                    activeTransactions.has(connection)
                ) {
                    throw new Error(
                        'Commercial transaction already active.',
                    );
                }

                await lockAccessControl(connection);

                scope.connection = connection;
                scope.active = true;

                activeTransactions.add(connection);

                try {
                    return await performOperation(connection);
                } finally {
                    scope.active = false;
                    scope.connection = null;

                    activeTransactions.delete(connection);
                }
            },
            {
                isolationLevel:
                    COMMERCIAL_TRANSACTION_POLICY.isolationLevel,
            },
        ),
    );
}

export const COMMERCIAL_TRANSACTION_CAPABILITIES =
    Object.freeze({
        existingAccessControlLock: true,
        transactionScopedSerialization: true,
        privateTransactionTracking: true,
        asynchronousContextTracking: true,
        originatingConnectionValidation: true,
        nestedCommercialTransactionProtection: true,
        expiredTransactionContextRejection: true,
        explicitIsolationLevel: true,
        automaticRetry: false,
        existingMutationCallersReconciled: false,
        activationReady: false,
    });
