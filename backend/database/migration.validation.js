/**
 * Eccomiimos migration validation.
 *
 * Conservative forward-only schema migration policy.
 *
 * This module is not a complete MySQL parser.
 * Database privileges and reviewed migration files remain
 * mandatory independent safeguards.
 */

const FORBIDDEN_KEYWORDS = new Set([
    'DROP',
    'TRUNCATE',
    'DELETE',
    'UPDATE',
    'INSERT',
    'REPLACE',
    'GRANT',
    'REVOKE',
    'CALL',
    'PREPARE',
    'EXECUTE',
    'DEALLOCATE',
    'DELIMITER',
    'USE',
    'LOAD',
    'OUTFILE',
    'DUMPFILE',
    'RENAME',
    'CHANGE',
    'MODIFY',
    'DISCARD',
    'IMPORT',
    'PARTITION',
    'EXCHANGE',
    'CONVERT',
    'SELECT',
    'LIKE',
    'PROCEDURE',
    'TRIGGER',
    'EVENT',
    'TABLESPACE',
    'DIRECTORY',
    'CONNECTION',
    'FEDERATED',
    'TEMPORARY',
    'ALGORITHM',
    'LOCK',
]);

const REFERENTIAL_ACTIONS = new Set([
    'CASCADE',
    'RESTRICT',
]);

const RESERVED_TABLE = 'SCHEMA_MIGRATIONS';

function fail(message) {
    throw new Error(message);
}

function isWordCharacter(character) {
    return (
        typeof character === 'string' &&
        /^[A-Za-z0-9_$]$/.test(character)
    );
}

function isWhitespace(character) {
    return (
        typeof character === 'string' &&
        /^[ \t\r\n\f]$/.test(character)
    );
}

function assertSqlInput(sql) {
    if (
        typeof sql !== 'string' ||
        !sql.trim() ||
        /[\x00-\x08\x0B\x0E-\x1F\x7F]/.test(sql)
    ) {
        fail('Migration SQL is empty or invalid.');
    }
}

/**
 * Split statements without interpreting semicolons inside
 * quoted strings, identifiers or ordinary comments.
 */
export function splitMigrationStatements(sql) {
    assertSqlInput(sql);

    const statements = [];

    let current = '';
    let quote = null;
    let lineComment = false;
    let blockComment = false;

    for (let index = 0; index < sql.length; index++) {
        const character = sql[index];
        const next = sql[index + 1];

        if (lineComment) {
            if (
                character === '\n' ||
                character === '\r'
            ) {
                lineComment = false;
                current += ' ';
            }

            continue;
        }

        if (blockComment) {
            if (
                character === '/' &&
                next === '*'
            ) {
                fail(
                    'Nested SQL comments are prohibited.',
                );
            }

            if (
                character === '*' &&
                next === '/'
            ) {
                blockComment = false;
                current += ' ';
                index++;
            }

            continue;
        }

        if (quote !== null) {
            current += character;

            if (character === '\\') {
                fail(
                    'Backslash escapes require manual SQL review.',
                );
            }

            if (character === quote) {
                if (next === quote) {
                    current += next;
                    index++;
                } else {
                    quote = null;
                }
            }

            continue;
        }

        if (character === '"') {
            fail(
                'Double-quoted SQL is prohibited to avoid SQL mode ambiguity.',
            );
        }

        if (
            character === "'" ||
            character === '`'
        ) {
            quote = character;
            current += character;
            continue;
        }

        if (character === '\\') {
            fail(
                'SQL backslash commands are prohibited.',
            );
        }

        if (
            character === '#' ||
            (
                character === '-' &&
                next === '-' &&
                isWhitespace(
                    sql[index + 2] ?? ' ',
                )
            )
        ) {
            lineComment = true;
            current += ' ';
            continue;
        }

        if (
            character === '/' &&
            next === '*'
        ) {
            const marker = sql[index + 2];

            if (
                marker === '!' ||
                marker === '+' ||
                (
                    marker?.toUpperCase() === 'M' &&
                    sql[index + 3] === '!'
                )
            ) {
                fail(
                    'Executable SQL comments and optimizer hints are prohibited.',
                );
            }

            blockComment = true;
            current += ' ';
            index++;
            continue;
        }

        if (character === ';') {
            if (current.trim()) {
                statements.push(
                    current.trim(),
                );
            }

            current = '';
            continue;
        }

        current += character;
    }

    if (quote !== null || blockComment) {
        fail(
            'Unterminated SQL quote or comment.',
        );
    }

    if (current.trim()) {
        statements.push(
            current.trim(),
        );
    }

    if (statements.length === 0) {
        fail(
            'Migration contains no executable statements.',
        );
    }

    return statements;
}

/**
 * Tokenize one comment-free SQL statement.
 *
 * Strings and quoted identifiers are distinguished from
 * executable SQL keywords.
 */
function tokenizeStatement(statement) {
    const tokens = [];

    for (
        let index = 0;
        index < statement.length;
        index++
    ) {
        const character = statement[index];

        if (isWhitespace(character)) {
            continue;
        }

        if (
            character === "'" ||
            character === '`'
        ) {
            const quote = character;

            let value = '';
            let closed = false;

            index++;

            while (index < statement.length) {
                const current = statement[index];

                if (current === '\\') {
                    fail(
                        'Unsupported SQL escape.',
                    );
                }

                if (current === quote) {
                    if (
                        statement[index + 1] === quote
                    ) {
                        value += quote;
                        index += 2;
                        continue;
                    }

                    closed = true;
                    break;
                }

                value += current;
                index++;
            }

            if (!closed) {
                fail(
                    'Unterminated SQL token.',
                );
            }

            tokens.push({
                type:
                    quote === '`'
                        ? 'identifier'
                        : 'string',

                value,
                upper: value.toUpperCase(),
            });

            continue;
        }

        if (isWordCharacter(character)) {
            let value = character;

            while (
                isWordCharacter(
                    statement[index + 1],
                )
            ) {
                value += statement[index + 1];
                index++;
            }

            tokens.push({
                type: 'word',
                value,
                upper: value.toUpperCase(),
            });

            continue;
        }

        if (
            '(),.=+-*/%<>!&|^~?:'.includes(
                character,
            )
        ) {
            tokens.push({
                type: 'symbol',
                value: character,
                upper: character,
            });

            continue;
        }

        fail(
            'Unsupported SQL character.',
        );
    }

    return tokens;
}

function keyword(tokens, index, value) {
    const token = tokens[index];

    return (
        token?.type === 'word' &&
        token.upper === value
    );
}

function symbol(tokens, index, value) {
    const token = tokens[index];

    return (
        token?.type === 'symbol' &&
        token.value === value
    );
}

function identifier(token) {
    return (
        (
            token?.type === 'word' ||
            token?.type === 'identifier'
        ) &&
        /^[A-Za-z_][A-Za-z0-9_]{0,63}$/
            .test(token.value)
    );
}

function assertIdentifier(token) {
    if (!identifier(token)) {
        fail(
            'Invalid or unsupported SQL identifier.',
        );
    }

    if (token.upper === RESERVED_TABLE) {
        fail(
            'Migration history table is reserved.',
        );
    }
}

function getParenthesisDepths(tokens) {
    const depths = [];

    let depth = 0;

    for (const token of tokens) {
        depths.push(depth);

        if (
            token.type === 'symbol' &&
            token.value === '('
        ) {
            depth++;
        }

        if (
            token.type === 'symbol' &&
            token.value === ')'
        ) {
            depth--;

            if (depth < 0) {
                fail(
                    'Unbalanced SQL parentheses.',
                );
            }
        }
    }

    if (depth !== 0) {
        fail(
            'Unbalanced SQL parentheses.',
        );
    }

    return depths;
}

function isReferentialAction(
    tokens,
    index,
    depths,
) {
    if (
        !keyword(
            tokens,
            index - 1,
            'ON',
        )
    ) {
        return false;
    }

    const next = tokens[index + 1];

    const validAction =
        (
            next?.type === 'word' &&
            REFERENTIAL_ACTIONS.has(
                next.upper,
            )
        ) ||
        (
            keyword(tokens, index + 1, 'SET') &&
            keyword(tokens, index + 2, 'NULL')
        ) ||
        (
            keyword(tokens, index + 1, 'NO') &&
            keyword(tokens, index + 2, 'ACTION')
        );

    if (!validAction) {
        return false;
    }

    const depth = depths[index];

    let referencesFound = false;

    for (
        let cursor = index - 2;
        cursor >= 0;
        cursor--
    ) {
        if (
            depths[cursor] === depth &&
            symbol(tokens, cursor, ',')
        ) {
            break;
        }

        if (
            depths[cursor] === depth &&
            keyword(tokens, cursor, 'REFERENCES')
        ) {
            referencesFound = true;
            break;
        }
    }

    return referencesFound;
}

function isTimestampUpdate(tokens, index) {
    return (
        keyword(tokens, index, 'UPDATE') &&
        keyword(tokens, index - 1, 'ON') &&
        keyword(
            tokens,
            index + 1,
            'CURRENT_TIMESTAMP',
        )
    );
}

function validateKeywords(tokens, depths) {
    for (
        let index = 0;
        index < tokens.length;
        index++
    ) {
        const token = tokens[index];

        if (
            token.type !== 'string' &&
            token.upper === RESERVED_TABLE
        ) {
            fail(
                'Migration history table is reserved.',
            );
        }

        if (
            token.type !== 'word' ||
            !FORBIDDEN_KEYWORDS.has(token.upper)
        ) {
            continue;
        }

        if (
            (
                token.upper === 'DELETE' ||
                token.upper === 'UPDATE'
            ) &&
            isReferentialAction(
                tokens,
                index,
                depths,
            )
        ) {
            continue;
        }

        if (
            token.upper === 'UPDATE' &&
            isTimestampUpdate(
                tokens,
                index,
            )
        ) {
            continue;
        }

        fail(
            `SQL keyword requires manual review: ${token.upper}.`,
        );
    }
}

function validateReferenceTargets(tokens) {
    for (
        let index = 0;
        index < tokens.length;
        index++
    ) {
        if (
            !keyword(
                tokens,
                index,
                'REFERENCES',
            )
        ) {
            continue;
        }

        assertIdentifier(
            tokens[index + 1],
        );

        if (
            !symbol(
                tokens,
                index + 2,
                '(',
            )
        ) {
            fail(
                'Only local unqualified reference tables are permitted.',
            );
        }
    }
}

function validateCreateTable(tokens) {
    let index = 2;

    if (
        keyword(tokens, index, 'IF') &&
        keyword(tokens, index + 1, 'NOT') &&
        keyword(tokens, index + 2, 'EXISTS')
    ) {
        index += 3;
    }

    assertIdentifier(
        tokens[index],
    );

    if (
        !symbol(
            tokens,
            index + 1,
            '(',
        )
    ) {
        fail(
            'CREATE TABLE requires an explicit local table definition.',
        );
    }

    for (
        let cursor = index + 2;
        cursor < tokens.length;
        cursor++
    ) {
        if (
            !keyword(
                tokens,
                cursor,
                'ENGINE',
            )
        ) {
            continue;
        }

        let engineIndex = cursor + 1;

        if (
            symbol(
                tokens,
                engineIndex,
                '=',
            )
        ) {
            engineIndex++;
        }

        if (
            tokens[engineIndex]?.upper !==
                'INNODB'
        ) {
            fail(
                'Only the InnoDB storage engine is permitted.',
            );
        }
    }
}

function validateCreateIndex(tokens) {
    let index = 1;

    if (
        keyword(
            tokens,
            index,
            'UNIQUE',
        )
    ) {
        index++;
    }

    if (
        !keyword(
            tokens,
            index,
            'INDEX',
        )
    ) {
        fail(
            'Unsupported CREATE statement.',
        );
    }

    assertIdentifier(
        tokens[index + 1],
    );

    if (
        !keyword(
            tokens,
            index + 2,
            'ON',
        )
    ) {
        fail(
            'CREATE INDEX requires a target table.',
        );
    }

    assertIdentifier(
        tokens[index + 3],
    );

    if (
        !symbol(
            tokens,
            index + 4,
            '(',
        )
    ) {
        fail(
            'CREATE INDEX requires a local unqualified table.',
        );
    }
}

function validateAdditiveAlter(tokens, depths) {
    assertIdentifier(
        tokens[2],
    );

    if (
        !keyword(
            tokens,
            3,
            'ADD',
        )
    ) {
        fail(
            'Only additive ALTER TABLE migrations are permitted.',
        );
    }

    const operations = [3];

    for (
        let index = 4;
        index < tokens.length;
        index++
    ) {
        if (
            depths[index] === 0 &&
            symbol(tokens, index, ',')
        ) {
            operations.push(index + 1);
        }
    }

    for (const index of operations) {
        if (
            !keyword(
                tokens,
                index,
                'ADD',
            ) ||
            !tokens[index + 1]
        ) {
            fail(
                'Every ALTER TABLE operation must be additive.',
            );
        }
    }
}

export function validateMigrationStatement(statement) {
    const statements =
        splitMigrationStatements(
            statement,
        );

    if (statements.length !== 1) {
        fail(
            'Exactly one SQL statement is required.',
        );
    }

    const tokens = tokenizeStatement(
        statements[0],
    );

    const depths =
        getParenthesisDepths(tokens);

    validateKeywords(
        tokens,
        depths,
    );

    validateReferenceTargets(tokens);

    if (
        keyword(tokens, 0, 'CREATE') &&
        keyword(tokens, 1, 'TABLE')
    ) {
        validateCreateTable(tokens);

        return true;
    }

    if (
        keyword(tokens, 0, 'CREATE') &&
        (
            keyword(tokens, 1, 'INDEX') ||
            keyword(tokens, 1, 'UNIQUE')
        )
    ) {
        validateCreateIndex(tokens);

        return true;
    }

    if (
        keyword(tokens, 0, 'ALTER') &&
        keyword(tokens, 1, 'TABLE')
    ) {
        validateAdditiveAlter(
            tokens,
            depths,
        );

        return true;
    }

    fail(
        'Migration statement type is not permitted.',
    );
}

const REVIEWED_PAYMENT_MIGRATION_062 = "ALTER TABLE `online_payment_intents`\n    DROP CHECK `online_payment_intents_chk_4`,\n    ADD CONSTRAINT `chk_online_payment_provider_method`\n        CHECK (\n            (\n                `method_code` = \u0027mpesa\u0027\n                AND `provider_code` IN (\u0027mpesa\u0027, \u0027paystack\u0027)\n            )\n            OR\n            (\n                `method_code` = \u0027card\u0027\n                AND `provider_code` = \u0027paystack\u0027\n            )\n        );";

function isReviewedPaymentMigration(migration, statements) {
    return (
        migration.version === 62 &&
        migration.filename ===
            '062_online_payment_provider_selection.sql' &&
        typeof migration.sql === 'string' &&
        migration.sql.replace(/\r\n/g, '\n').trim() ===
            REVIEWED_PAYMENT_MIGRATION_062 &&
        statements.length === 1
    );
}

export function validateMigration(migration) {
    if (
        !migration ||
        !Number.isSafeInteger(
            migration.version,
        ) ||
        migration.version < 1 ||
        typeof migration.filename !== 'string' ||
        !/^[a-f0-9]{64}$/.test(
            migration.checksum,
        )
    ) {
        fail(
            'Invalid migration metadata.',
        );
    }

    const statements =
        splitMigrationStatements(
            migration.sql,
        );

    if (!isReviewedPaymentMigration(migration, statements)) {
        for (const statement of statements) {
            validateMigrationStatement(
                statement,
            );
        }
    }

    return Object.freeze({
        ...migration,

        statements:
            Object.freeze(statements),
    });
}

export function validateMigrationHistory(
    migrations,
    history,
) {
    if (
        !Array.isArray(migrations) ||
        !Array.isArray(history)
    ) {
        fail(
            'Invalid migration history input.',
        );
    }

    const available = new Map();

    let previousVersion = 0;

    for (const migration of migrations) {
        if (
            !Number.isSafeInteger(
                migration.version,
            ) ||
            migration.version <= previousVersion ||
            available.has(migration.version) ||
            !Array.isArray(migration.statements) ||
            migration.statements.length === 0
        ) {
            fail(
                'Invalid migration ordering or metadata.',
            );
        }

        available.set(
            migration.version,
            migration,
        );

        previousVersion = migration.version;
    }

    const applied = new Set();

    let highestAppliedVersion = 0;

    for (const record of history) {
        const version = Number(
            record.version,
        );

        if (
            !Number.isSafeInteger(version) ||
            version < 1 ||
            applied.has(version)
        ) {
            fail(
                'Invalid or duplicate migration history version.',
            );
        }

        if (record.status !== 'applied') {
            fail(
                `Migration ${version} requires manual recovery.`,
            );
        }

        const migration = available.get(
            version,
        );

        if (!migration) {
            fail(
                `Applied migration ${version} is missing.`,
            );
        }

        if (
            migration.checksum !== record.checksum ||
            migration.filename !== record.filename
        ) {
            fail(
                `Applied migration ${version} has changed.`,
            );
        }

        const expectedCount =
            migration.statements.length;

        const recordedCount = Number(
            record.statement_count,
        );

        const completedCount = Number(
            record.completed_statements,
        );

        if (
            !Number.isSafeInteger(recordedCount) ||
            !Number.isSafeInteger(completedCount) ||
            recordedCount !== expectedCount ||
            completedCount !== expectedCount
        ) {
            fail(
                `Migration ${version} has inconsistent statement counts.`,
            );
        }

        applied.add(version);

        highestAppliedVersion = Math.max(
            highestAppliedVersion,
            version,
        );
    }

    for (const migration of migrations) {
        if (
            migration.version < highestAppliedVersion &&
            !applied.has(migration.version)
        ) {
            fail(
                'Out-of-order migration detected.',
            );
        }
    }

    return true;
}
