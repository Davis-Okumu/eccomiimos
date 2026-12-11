/**
 * Internal communication preflight repository.
 *
 * Every statement is fixed and owner-scoped.
 * No caller-provided SQL, recipient or authorization flag.
 *
 * These reads verify current state, not historical event
 * identity, and never authorize external delivery.
 */

const DOMAIN_RULES = Object.freeze({
    invoice_available: Object.freeze({
        channels: Object.freeze(['email']),
        sql: `
            SELECT i.public_id AS publicId
            FROM invoices i
            WHERE i.public_id = ?
              AND i.client_id = ?
              AND i.issued_at IS NOT NULL
              AND i.voided_at IS NULL
              AND i.status IN (
                  'issued',
                  'sent',
                  'partially_paid',
                  'paid',
                  'overdue'
              )
            LIMIT 1
            FOR UPDATE
        `,
    }),

    appointment_confirmed: Object.freeze({
        channels: Object.freeze(['email', 'sms']),
        sql: `
            SELECT a.public_id AS publicId
            FROM appointments a
            WHERE a.public_id = ?
              AND a.client_id = ?
              AND a.status = 'confirmed'
              AND a.starts_at > UTC_TIMESTAMP(6)
            LIMIT 1
            FOR UPDATE
        `,
    }),

    quotation_available: Object.freeze({
        channels: Object.freeze(['email']),
        sql: `
            SELECT q.public_id AS publicId
            FROM quotations q
            WHERE q.public_id = ?
              AND q.client_id = ?
              AND q.sent_at IS NOT NULL
              AND q.status = 'sent'
            LIMIT 1
            FOR UPDATE
        `,
    }),

    project_updated: Object.freeze({
        channels: Object.freeze(['email']),
        sql: `
            SELECT p.public_id AS publicId
            FROM projects p
            WHERE p.public_id = ?
              AND p.client_id = ?
              AND p.archived_at IS NULL
              AND p.status IN (
                  'planned',
                  'in_progress',
                  'on_hold',
                  'completed'
              )
            LIMIT 1
            FOR UPDATE
        `,
    }),

    document_available: Object.freeze({
        channels: Object.freeze(['email']),
        sql: `
            SELECT d.public_id AS publicId
            FROM documents d
            INNER JOIN document_access_grants g
                ON g.document_id = d.id
               AND g.client_id = ?
            WHERE d.public_id = ?
              AND (
                  d.client_id IS NULL
                  OR d.client_id = ?
              )
              AND d.archived_at IS NULL
              AND d.visibility = 'private'
              AND d.status = 'active'
              AND (
                  d.expiry_date IS NULL
                  OR d.expiry_date >= UTC_DATE()
              )
              AND g.revoked_at IS NULL
              AND (
                  g.expires_at IS NULL
                  OR g.expires_at > UTC_TIMESTAMP(6)
              )
            LIMIT 1
            FOR UPDATE
        `,
    }),

    payment_received: Object.freeze({
        channels: Object.freeze(['email']),
        sql: `
            SELECT op.public_id AS publicId
            FROM online_payment_intents op
            INNER JOIN payments p
                ON p.id = op.payment_id
            WHERE op.public_id = ?
              AND op.client_id = ?
              AND p.client_id = op.client_id
              AND op.provider_environment = 'production'
              AND op.status = 'verified'
              AND op.verified_at IS NOT NULL
              AND op.settled_at IS NOT NULL
              AND op.verification_evidence_json IS NOT NULL
              AND p.status = 'completed'
            LIMIT 1
            FOR UPDATE
        `,
    }),
});

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function requireBusinessCommunicationTransaction(
    connection,
) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.commit !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'A caller-owned transaction is required.',
        );
    }

    return connection;
}

export function normalizeBusinessCommunicationCandidate(
    input,
) {
    if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input)
    ) {
        throw new TypeError('Invalid communication candidate.');
    }

    const allowedFields = new Set([
        'templateCode',
        'channel',
        'clientId',
        'subjectPublicId',
    ]);

    for (const key of Object.keys(input)) {
        if (!allowedFields.has(key)) {
            throw new TypeError(
                'Unexpected communication candidate field.',
            );
        }
    }

    const {
        templateCode,
        channel,
        clientId,
        subjectPublicId,
    } = input;

    if (
        typeof templateCode !== 'string' ||
        !Object.hasOwn(DOMAIN_RULES, templateCode)
    ) {
        throw new TypeError(
            'Unsupported business communication template.',
        );
    }

    const rule = DOMAIN_RULES[templateCode];

    if (!rule.channels.includes(channel)) {
        throw new TypeError(
            'Unsupported business communication channel.',
        );
    }

    if (
        typeof clientId !== 'number' &&
        typeof clientId !== 'string'
    ) {
        throw new TypeError('Invalid customer identifier.');
    }

    if (!/^[1-9]\d*$/.test(String(clientId))) {
        throw new TypeError('Invalid customer identifier.');
    }

    const normalizedClientId = Number(clientId);

    if (
        !Number.isSafeInteger(normalizedClientId) ||
        normalizedClientId <= 0
    ) {
        throw new TypeError('Invalid customer identifier.');
    }

    if (
        typeof subjectPublicId !== 'string' ||
        !UUID_PATTERN.test(subjectPublicId)
    ) {
        throw new TypeError(
            'Invalid business record identifier.',
        );
    }

    return Object.freeze({
        templateCode,
        channel,
        clientId: normalizedClientId,
        subjectPublicId: subjectPublicId.toLowerCase(),
    });
}

export function listBusinessCommunicationDomains() {
    return Object.freeze(
        Object.entries(DOMAIN_RULES).map(
            ([templateCode, rule]) =>
                Object.freeze({
                    templateCode,
                    channels: rule.channels,
                }),
        ),
    );
}

async function readOne(
    connection,
    sql,
    parameters,
) {
    requireBusinessCommunicationTransaction(connection);

    const [rows] = await connection.execute(
        sql,
        parameters,
    );

    if (!Array.isArray(rows) || rows.length > 1) {
        throw new Error(
            'Unexpected communication repository result.',
        );
    }

    return rows[0] ?? null;
}

/**
 * Resolve the communication recipient from the account.
 *
 * Verification of this recipient is performed separately by
 * the canonical protected communication eligibility service.
 */
export async function readBusinessCommunicationAccount(
    candidate,
    connection,
) {
    const input =
        normalizeBusinessCommunicationCandidate(candidate);

    const row = await readOne(
        connection,
        `
            SELECT id, email, phone
            FROM clients
            WHERE id = ?
              AND status = 'active'
              AND archived_at IS NULL
            LIMIT 1
            FOR UPDATE
        `,
        [input.clientId],
    );

    if (!row || String(row.id) !== String(input.clientId)) {
        return null;
    }

    const recipient = input.channel === 'email'
        ? row.email
        : row.phone;

    if (
        typeof recipient !== 'string' ||
        !recipient.trim() ||
        recipient.length > 320
    ) {
        return null;
    }

    return Object.freeze({
        clientId: input.clientId,
        recipient: recipient.trim(),
    });
}

export async function verifyBusinessCommunicationDomainState(
    candidate,
    connection,
) {
    const input =
        normalizeBusinessCommunicationCandidate(candidate);

    const rule = DOMAIN_RULES[input.templateCode];

    const parameters =
        input.templateCode === 'document_available'
            ? [
                input.clientId,
                input.subjectPublicId,
                input.clientId,
            ]
            : [
                input.subjectPublicId,
                input.clientId,
            ];

    const row = await readOne(
        connection,
        rule.sql,
        parameters,
    );

    return (
        typeof row?.publicId === 'string' &&
        row.publicId.toLowerCase() === input.subjectPublicId
    );
}

/**
 * Resolve only the business variables used by the
 * registered transactional communication templates.
 *
 * Reuse the owner-scoped domain statements and their
 * current-state restrictions.
 */
export async function resolveBusinessCommunicationVariables(
    candidate,
    template,
    connection,
) {
    const input =
        normalizeBusinessCommunicationCandidate(candidate);

    requireBusinessCommunicationTransaction(connection);

    const content = [
        template?.subjectTemplate ?? '',
        template?.bodyTemplate ?? '',
    ].join('\n');

    const needsReference =
        /\{\{\s*reference\s*\}\}/.test(content);

    const needsAppointmentDate =
        /\{\{\s*appointment_date\s*\}\}/.test(content);

    if (!needsReference && !needsAppointmentDate) {
        return Object.freeze({});
    }

    const projections = Object.freeze({
        invoice_available: 'i.reference AS reference',

        quotation_available: 'q.reference AS reference',

        project_updated: 'p.reference AS reference',

        payment_received: 'p.reference AS reference',

        appointment_confirmed:
            "DATE_FORMAT(a.starts_at, '%Y-%m-%d %H:%i UTC') AS appointment_date",
    });

    const projection = projections[input.templateCode];

    if (!projection) {
        throw new Error(
            'Authoritative business template variable unavailable.',
        );
    }

    if (
        needsAppointmentDate !==
            (input.templateCode === 'appointment_confirmed') ||
        needsReference === needsAppointmentDate
    ) {
        throw new Error(
            'Business template variable classification mismatch.',
        );
    }

    const rule = DOMAIN_RULES[input.templateCode];

    const sql = rule.sql.replace(
        /SELECT\s+[iapq]|SELECT\s+op/,
        match => match,
    );

    const resolvedSql = sql.replace(
        /SELECT\s+(?:i|a|q|p|op)\.public_id AS publicId/,
        match => `${match}, ${projection}`,
    );

    if (resolvedSql === sql) {
        throw new Error(
            'Authoritative domain projection unavailable.',
        );
    }

    const row = await readOne(
        connection,
        resolvedSql,
        [
            input.subjectPublicId,
            input.clientId,
        ],
    );

    if (
        !row ||
        String(row.publicId).toLowerCase() !==
            input.subjectPublicId
    ) {
        throw new Error(
            'Business template source is unavailable.',
        );
    }

    const key = needsReference
        ? 'reference'
        : 'appointment_date';

    const value = row[key];

    if (
        typeof value !== 'string' ||
        !value.trim() ||
        value.length > 190 ||
        /[\r\n\0]/.test(value)
    ) {
        throw new Error(
            'Authoritative template variable is invalid.',
        );
    }

    return Object.freeze({
        [key]: value.trim(),
    });
}
