import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

import {
    validateMigration,
    validateMigrationStatement,
} from './migration.validation.js';

const filename = '062_online_payment_provider_selection.sql';

const bytes = readFileSync(
    new URL(`./migrations/${filename}`, import.meta.url),
);

const sql = bytes.toString('utf8');

const migration = {
    version: 62,
    filename,
    checksum: createHash('sha256')
        .update(bytes)
        .digest('hex'),
    sql,
};

assert.equal(
    validateMigration(migration).statements.length,
    1,
);

for (const statement of [
    'DROP TABLE payments;',
    'DELETE FROM payments;',
    'TRUNCATE TABLE payments;',
    'ALTER TABLE payments DROP COLUMN amount;',
    'ALTER TABLE payments DROP CHECK unrelated_constraint;',
]) {
    assert.throws(() =>
        validateMigrationStatement(statement),
    );
}

assert.throws(() =>
    validateMigration({
        ...migration,
        version: 63,
    }),
);

assert.throws(() =>
    validateMigration({
        ...migration,
        filename: '062_unreviewed_change.sql',
    }),
);

assert.throws(() =>
    validateMigration({
        ...migration,
        sql: sql.replace(
            "('mpesa', 'paystack')",
            "('mpesa', 'unreviewed')",
        ),
    }),
);

assert.throws(() =>
    validateMigration({
        ...migration,
        sql: sql + '\nDROP TABLE payments;',
    }),
);

console.log('EXACT_MIGRATION_062_AUTHORIZED=true');
console.log('DESTRUCTIVE_MIGRATIONS_BLOCKED=true');
console.log('UNREVIEWED_SQL_BLOCKED=true');
console.log('OFFLINE_MIGRATION_POLICY_VERIFIED=true');
