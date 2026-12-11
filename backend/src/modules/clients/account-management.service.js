import {
    queryOne,
    executeMutation,
    withTransaction,
} from '../../database/index.js';

import {
    AuthorizationError,
    NotFoundError,
    ValidationError,
} from '../../errors/index.js';

import {
    recordAuditEvent,
} from '../audit/audit.service.js';

import {
    revokeAllAccountSessions,
} from '../auth/session.repository.js';

const definitions = Object.freeze({
    admin: Object.freeze({
        table: 'administrators',
        updatedBy: 'updated_by',
        resource: 'administrators',
        fields: Object.freeze({
            firstName: 'first_name',
            lastName: 'last_name',
            phone: 'phone',
            jobTitle: 'job_title',
            department: 'department',
        }),
    }),

    client: Object.freeze({
        table: 'clients',
        updatedBy: 'updated_by_admin_id',
        resource: 'clients',
        fields: Object.freeze({
            firstName: 'first_name',
            lastName: 'last_name',
            phone: 'phone',
            companyName: 'company_name',
        }),
    }),
});

function getDefinition(actorType) {
    if (!Object.hasOwn(definitions, actorType)) {
        throw new TypeError('Invalid account type.');
    }

    return definitions[actorType];
}

function assertAdministrator(auth, resource, action) {
    if (
        auth?.actorType !== 'admin' ||
        !auth.actorId ||
        !Array.isArray(auth.permissions) ||
        !auth.permissions.some((permission) =>
            permission.resource === resource &&
            permission.action === action &&
            permission.accessScope === 'all'
        )
    ) {
        throw new AuthorizationError();
    }
}

async function lockTarget(
    definition,
    publicId,
    connection,
) {
    const account = await queryOne(
        `SELECT id, public_id, status, row_version,
                phone, password_hash
         FROM ${definition.table}
         WHERE public_id = ?
           AND archived_at IS NULL
         FOR UPDATE`,
        [publicId],
        connection,
    );

    if (!account) {
        throw new NotFoundError();
    }

    return account;
}

function getAssignments(definition, input) {
    const assignments = [];
    const parameters = [];

    for (const [key, value] of Object.entries(input)) {
        if (!Object.hasOwn(definition.fields, key)) {
            throw new ValidationError();
        }

        assignments.push(
            `${definition.fields[key]} = ?`,
        );

        parameters.push(value);
    }

    if (!assignments.length) {
        throw new ValidationError();
    }

    return {
        assignments,
        parameters,
    };
}

export async function updateAccountProfile({
    actorType,
    publicId,
    input,
    auth,
    selfService = false,
}) {
    const definition = getDefinition(actorType);

    if (selfService) {
        if (
            actorType !== 'client' ||
            auth?.actorType !== 'client' ||
            !auth.actorId ||
            auth.actorPublicId !== publicId
        ) {
            throw new AuthorizationError();
        }
    } else {
        assertAdministrator(
            auth,
            definition.resource,
            actorType === 'admin' ? 'manage' : 'update',
        );
    }

    const {
        assignments,
        parameters,
    } = getAssignments(definition, input);

    return withTransaction(async (connection) => {
        const account = await lockTarget(
            definition,
            publicId,
            connection,
        );

        if (
            selfService &&
            (
                String(account.id) !==
                    String(auth.actorId) ||
                account.status !== 'active'
            )
        ) {
            throw new AuthorizationError();
        }

        if (
            actorType === 'client' &&
            Object.hasOwn(input, 'companyName') &&
            input.companyName === null
        ) {
            const client = await queryOne(
                `SELECT client_type
                 FROM clients
                 WHERE id = ?`,
                [account.id],
                connection,
            );

            if (client.client_type === 'company') {
                throw new ValidationError();
            }
        }

        if (
            Object.hasOwn(input, 'phone') &&
            (input.phone ?? null) !== (account.phone ?? null)
        ) {
            assignments.push('phone_verified_at = NULL');
        }

        if (auth.actorType === 'admin') {
            assignments.push(
                `${definition.updatedBy} = ?`,
            );

            parameters.push(auth.actorId);
        }

        assignments.push(
            'row_version = row_version + 1',
        );

        await executeMutation(
            `UPDATE ${definition.table}
             SET ${assignments.join(', ')}
             WHERE id = ?`,
            [...parameters, account.id],
            connection,
        );

        await recordAuditEvent({
            auth,
            action: 'update',
            resourceType: definition.resource,
            resourceId: publicId,
            outcome: 'success',
            severity: 'info',
            metadata: {
                changedFieldCount:
                    Object.keys(input).length,
            },
        }, connection);

        return {
            publicId,
            updated: true,
        };
    });
}

export async function updateClientStatus({
    publicId,
    status,
    auth,
}) {
    assertAdministrator(
        auth,
        'clients',
        'update',
    );

    if (!['active', 'inactive'].includes(status)) {
        throw new ValidationError();
    }

    return withTransaction(async (connection) => {
        const account = await lockTarget(
            definitions.client,
            publicId,
            connection,
        );

        // Do not override security suspensions
        // or incomplete account registration.
        if (
            !['active', 'inactive'].includes(
                account.status,
            )
        ) {
            throw new AuthorizationError();
        }

        if (
            status === 'active' &&
            (
                typeof account.password_hash !== 'string' ||
                !account.password_hash.length
            )
        ) {
            throw new ValidationError();
        }

        if (account.status === status) {
            return {
                publicId,
                status,
                changed: false,
            };
        }

        await executeMutation(
            `UPDATE clients
             SET status = ?,
                 updated_by_admin_id = ?,
                 row_version = row_version + 1
             WHERE id = ?`,
            [
                status,
                auth.actorId,
                account.id,
            ],
            connection,
        );

        await revokeAllAccountSessions(
            'client',
            account.id,
            connection,
        );

        await recordAuditEvent({
            auth,
            action: 'status_update',
            resourceType: 'clients',
            resourceId: publicId,
            outcome: 'success',
            severity: 'info',
            metadata: {
                reasonCode:
                    status === 'inactive'
                        ? 'CLIENT_DEACTIVATED'
                        : 'CLIENT_REACTIVATED',
            },
        }, connection);

        return {
            publicId,
            status,
            changed: true,
        };
    });
}