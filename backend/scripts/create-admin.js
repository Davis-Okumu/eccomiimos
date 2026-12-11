import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { stdin, stdout } from 'node:process';

import { z } from 'zod';

import {
    initializeDatabasePool,
    closeDatabasePool,
    withTransaction,
    queryOne,
    executeMutation,
} from '../src/database/index.js';

import {
    createPasswordHash,
} from '../src/modules/auth/password.service.js';

import {
    assertPasswordPolicy,
} from '../src/modules/auth/auth.policy.js';

import {
    recordAuditEvent,
} from '../src/modules/audit/audit.service.js';

const SUPER_ADMIN_ROLE = 'super_admin';

const identitySchema = z.object({
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().min(1).max(100),
    email: z.email().max(254).transform(
        (value) => value.toLowerCase(),
    ),
}).strict();

class BootstrapError extends Error {
    constructor(message) {
        super(message);
        this.name = 'BootstrapError';
    }
}

function createPrompt() {
    let muted = false;

    const output = new Writable({
        write(chunk, encoding, callback) {
            if (!muted) {
                stdout.write(chunk, encoding);
            }

            callback();
        },
    });

    const readline = createInterface({
        input: stdin,
        output,
        terminal: true,
        historySize: 0,
    });

    readline.on('SIGINT', () => {
        readline.close();
        process.exitCode = 130;
    });

    return {
        async question(label) {
            return readline.question(label);
        },

        async password(label) {
            stdout.write(label);
            muted = true;

            try {
                return await readline.question('');
            } finally {
                muted = false;
                stdout.write('\n');
            }
        },

        close() {
            readline.close();
        },
    };
}

async function collectAdministratorInput() {
    if (!stdin.isTTY || !stdout.isTTY) {
        throw new BootstrapError(
            'An interactive terminal is required.',
        );
    }

    const prompt = createPrompt();

    try {
        const firstName = await prompt.question(
            'First name: ',
        );

        const lastName = await prompt.question(
            'Last name: ',
        );

        const email = await prompt.question(
            'Email: ',
        );

        const identity = identitySchema.safeParse({
            firstName,
            lastName,
            email: email.trim(),
        });

        if (!identity.success) {
            throw new BootstrapError(
                'Enter valid names and an email address.',
            );
        }

        const password = await prompt.password(
            'Password: ',
        );

        const confirmation = await prompt.password(
            'Confirm password: ',
        );

        if (password !== confirmation) {
            throw new BootstrapError(
                'Passwords do not match.',
            );
        }

        try {
            assertPasswordPolicy(password);
        } catch {
            throw new BootstrapError(
                'Password does not satisfy the configured policy.',
            );
        }

        const approval = await prompt.question(
            'Create the initial super-administrator? [y/N]: ',
        );

        if (approval.trim().toLowerCase() !== 'y') {
            throw new BootstrapError(
                'Administrator creation cancelled.',
            );
        }

        const passwordHash = await createPasswordHash(
            password,
        );

        return {
            ...identity.data,
            passwordHash,
        };
    } finally {
        prompt.close();
    }
}

async function createInitialAdministrator(input) {
    return withTransaction(async (connection) => {
        // Lock the seeded super-administrator role first.
        // Concurrent invocations of this bootstrap command
        // must acquire the same lock.
        const role = await queryOne(
            `
                SELECT id
                FROM roles
                WHERE role_scope = 'admin'
                  AND code = ?
                  AND is_active = 1
                  AND archived_at IS NULL
                FOR UPDATE
            `,
            [SUPER_ADMIN_ROLE],
            connection,
        );

        if (!role) {
            throw new BootstrapError(
                'The active super_admin role is missing. Apply the access-control seeds first.',
            );
        }

        const permission = await queryOne(
            `
                SELECT COUNT(*) AS permission_count
                FROM role_permissions AS rp
                INNER JOIN permissions AS p
                    ON p.id = rp.permission_id
                WHERE rp.role_id = ?
                  AND p.permission_scope = 'admin'
                  AND p.is_active = 1
            `,
            [role.id],
            connection,
        );

        if (Number(permission?.permission_count ?? 0) < 1) {
            throw new BootstrapError(
                'The super_admin role has no active permissions.',
            );
        }

        // This command is intentionally limited to initial
        // installation, not general administrator management.
        const existing = await queryOne(
            `
                SELECT id
                FROM administrators
                ORDER BY id
                LIMIT 1
                FOR UPDATE
            `,
            [],
            connection,
        );

        if (existing) {
            throw new BootstrapError(
                'An administrator already exists. Use administrator management instead.',
            );
        }

        const publicId = randomUUID();

        const account = await executeMutation(
            `
                INSERT INTO administrators (
                    public_id,
                    first_name,
                    last_name,
                    email,
                    password_hash,
                    status,
                    mfa_required,
                    must_change_password,
                    password_changed_at
                )
                VALUES (
                    ?, ?, ?, ?, ?,
                    'active',
                    1,
                    0,
                    UTC_TIMESTAMP(6)
                )
            `,
            [
                publicId,
                input.firstName,
                input.lastName,
                input.email,
                input.passwordHash,
            ],
            connection,
        );

        if (account.affectedRows !== 1) {
            throw new BootstrapError(
                'Administrator insertion failed.',
            );
        }

        const administrator = await queryOne(
            `
                SELECT id
                FROM administrators
                WHERE public_id = ?
                FOR UPDATE
            `,
            [publicId],
            connection,
        );

        if (!administrator) {
            throw new BootstrapError(
                'Administrator identity could not be resolved.',
            );
        }

        const assignment = await executeMutation(
            `
                INSERT INTO administrator_roles (
                    administrator_id,
                    role_id,
                    assignment_scope,
                    assigned_at
                )
                VALUES (
                    ?, ?, 'admin', UTC_TIMESTAMP(6)
                )
            `,
            [
                administrator.id,
                role.id,
            ],
            connection,
        );

        if (assignment.affectedRows !== 1) {
            throw new BootstrapError(
                'Administrator role assignment failed.',
            );
        }

        await recordAuditEvent({
            action: 'create',
            resourceType: 'administrators',
            resourceId: publicId,
            outcome: 'success',
            severity: 'info',
            metadata: {
                reasonCode: 'INITIAL_ADMINISTRATOR_CREATED',
                affectedCount: 1,
            },
        }, connection);

        await recordAuditEvent({
            action: 'role_assigned',
            resourceType: 'administrators',
            resourceId: publicId,
            outcome: 'success',
            severity: 'info',
            metadata: {
                reasonCode: 'INITIAL_SUPER_ADMIN_ASSIGNED',
                affectedCount: 1,
            },
        }, connection);

        return {
            publicId,
            email: input.email,
            role: SUPER_ADMIN_ROLE,
        };
    });
}

async function main() {
    let poolAttempted = false;

    stdout.write(
        '\n' +
        '==========================================\n' +
        'ECCOMIIMOS ADMINISTRATOR SETUP\n' +
        '==========================================\n\n',
    );

    try {
        const input = await collectAdministratorInput();

        poolAttempted = true;

        await initializeDatabasePool();

        const administrator =
            await createInitialAdministrator(input);

        stdout.write(
            '\nAdministrator account created.\n' +
            `Email: ${administrator.email}\n` +
            `Public ID: ${administrator.publicId}\n` +
            `Role: ${administrator.role}\n` +
            'Password: Your chosen password\n' +
            'MFA enrollment: Required\n' +
            'Email verification: Pending\n\n',
        );
    } catch (error) {
        const message = error instanceof BootstrapError
            ? error.message
            : 'Administrator creation failed. Check database configuration and application logs.';

        process.stderr.write(`\n${message}\n`);

        if (process.exitCode !== 130) {
            process.exitCode = 1;
        }
    } finally {
        if (poolAttempted) {
            try {
                await closeDatabasePool();
            } catch {
                process.stderr.write(
                    'Database connection cleanup failed.\n',
                );

                process.exitCode = 1;
            }
        }
    }
}

await main();
