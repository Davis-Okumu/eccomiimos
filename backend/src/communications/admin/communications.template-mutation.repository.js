import { randomUUID } from 'node:crypto';

import {
    assertTemplateMutationServiceEnabled,
} from './communications.template-mutation.policy.js';

import {
    parseTemplateCreation,
    parseTemplateUpdate,
    parseTemplateActivation,
    parseTemplateMutationPublicId,
} from './communications.template-mutation.validation.js';

const TEMPLATE_COLUMNS = `
    public_id,
    code,
    channel,
    locale,
    subject_template,
    body_template,
    is_active,
    created_at,
    updated_at
`;

function assertConnection(connection) {
    if (
        !connection ||
        typeof connection.execute !== 'function' ||
        typeof connection.commit !== 'function' ||
        typeof connection.rollback !== 'function'
    ) {
        throw new TypeError(
            'A transaction connection is required.',
        );
    }
}

function assertMutationAccess(connection) {
    assertTemplateMutationServiceEnabled();
    assertConnection(connection);
}

function mapTemplate(row) {
    if (!row) {
        return null;
    }

    return {
        publicId: row.public_id,
        code: row.code,
        channel: row.channel,
        locale: row.locale,
        subjectTemplate: row.subject_template,
        bodyTemplate: row.body_template,
        active: Number(row.is_active) === 1,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    };
}

export async function lockTemplateForMutation(
    connection,
    publicId,
) {
    assertMutationAccess(connection);

    const validatedId = parseTemplateMutationPublicId(publicId);

    const [rows] = await connection.execute(
        `
            SELECT ${TEMPLATE_COLUMNS}
            FROM communication_templates
            WHERE public_id = ?
            LIMIT 1
            FOR UPDATE
        `,
        [validatedId],
    );

    return mapTemplate(rows[0]);
}

export async function lockTemplateIdentity(
    connection,
    identity,
) {
    assertMutationAccess(connection);

    const [rows] = await connection.execute(
        `
            SELECT ${TEMPLATE_COLUMNS}
            FROM communication_templates
            WHERE code = ?
              AND channel = ?
              AND locale = ?
            LIMIT 1
            FOR UPDATE
        `,
        [
            identity.code,
            identity.channel,
            identity.locale,
        ],
    );

    return mapTemplate(rows[0]);
}

export async function insertInactiveTemplate(
    connection,
    input,
) {
    assertMutationAccess(connection);

    const data = parseTemplateCreation(input);
    const publicId = randomUUID();

    await connection.execute(
        `
            INSERT INTO communication_templates (
                public_id,
                code,
                channel,
                locale,
                subject_template,
                body_template,
                is_active
            )
            VALUES (?, ?, ?, ?, ?, ?, 0)
        `,
        [
            publicId,
            data.code,
            data.channel,
            data.locale,
            data.subjectTemplate,
            data.bodyTemplate,
        ],
    );

    const created = await lockTemplateForMutation(
        connection,
        publicId,
    );

    if (!created || created.active) {
        throw new Error(
            'Inactive template creation integrity failure.',
        );
    }

    return created;
}

export async function updateTemplateContent(
    connection,
    publicId,
    input,
) {
    assertMutationAccess(connection);

    const data = parseTemplateUpdate(input);

    const existing = await lockTemplateForMutation(
        connection,
        publicId,
    );

    if (!existing) {
        return null;
    }

    const subjectTemplate =
        data.subjectTemplate === undefined
            ? existing.subjectTemplate
            : data.subjectTemplate;

    const bodyTemplate =
        data.bodyTemplate === undefined
            ? existing.bodyTemplate
            : data.bodyTemplate;

    if (
        subjectTemplate === existing.subjectTemplate &&
        bodyTemplate === existing.bodyTemplate
    ) {
        return {
            changed: false,
            template: existing,
        };
    }

    const [result] = await connection.execute(
        `
            UPDATE communication_templates
            SET subject_template = ?,
                body_template = ?,
                updated_at = CURRENT_TIMESTAMP(6)
            WHERE public_id = ?
        `,
        [
            subjectTemplate,
            bodyTemplate,
            existing.publicId,
        ],
    );

    if (result.affectedRows !== 1) {
        throw new Error(
            'Template content update integrity failure.',
        );
    }

    const updated = await lockTemplateForMutation(
        connection,
        existing.publicId,
    );

    if (
        !updated ||
        updated.active !== existing.active ||
        updated.code !== existing.code ||
        updated.channel !== existing.channel ||
        updated.locale !== existing.locale
    ) {
        throw new Error(
            'Template identity integrity failure.',
        );
    }

    return {
        changed: true,
        template: updated,
    };
}

export async function updateTemplateActivation(
    connection,
    publicId,
    input,
) {
    assertMutationAccess(connection);

    const data = parseTemplateActivation(input);

    const existing = await lockTemplateForMutation(
        connection,
        publicId,
    );

    if (!existing) {
        return null;
    }

    if (existing.active === data.active) {
        return {
            changed: false,
            template: existing,
        };
    }

    const [result] = await connection.execute(
        `
            UPDATE communication_templates
            SET is_active = ?,
                updated_at = CURRENT_TIMESTAMP(6)
            WHERE public_id = ?
        `,
        [
            data.active ? 1 : 0,
            existing.publicId,
        ],
    );

    if (result.affectedRows !== 1) {
        throw new Error(
            'Template activation integrity failure.',
        );
    }

    const updated = await lockTemplateForMutation(
        connection,
        existing.publicId,
    );

    if (!updated || updated.active !== data.active) {
        throw new Error(
            'Template activation verification failure.',
        );
    }

    return {
        changed: true,
        template: updated,
    };
}
