import {
    Router,
    z,
    randomUUID,
    text,
    queryRows,
    queryOne,
    executeMutation,
    withTransaction,
    requirePermission,
    requireJson,
    sendSuccess,
    adminGuard,
    parse,
    invalid,
    required,
    audit,
} from '../pages/content.shared.js';

const httpsUrl = z.string()
    .max(2048)
    .url()
    .refine(value => {
        try {
            const url = new URL(value);

            return url.protocol === 'https:' &&
                !url.username &&
                !url.password;
        } catch {
            return false;
        }
    });

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);

const editable = Object.freeze({
    'business.name': text(200),
    'business.email': z.string().email().max(254).nullable(),
    'business.phone': z.string()
        .max(32)
        .regex(/^[+0-9 ()-]+$/)
        .nullable(),
    'business.address': text(2000).nullable(),

    'website.title': text(255),
    'website.tagline': text(500).nullable(),

    'website.social_links': z.object({
        facebook: httpsUrl.optional(),
        instagram: httpsUrl.optional(),
        linkedin: httpsUrl.optional(),
        youtube: httpsUrl.optional(),
        x: httpsUrl.optional(),
        tiktok: httpsUrl.optional(),
    }).strict(),

    'branding.primary_color': color,
    'branding.accent_color': color,
    'branding.background_color': color,
});

const publicKeys = Object.freeze([
    ...Object.keys(editable),
    'business.country',
    'business.currency',
    'business.timezone',
    'business.locale',
    'properties.page_size',
]);

function decodeJson(value) {
    if (Buffer.isBuffer(value)) {
        return JSON.parse(value.toString('utf8'));
    }

    // JSON columns are normally decoded by mysql2.
    return value;
}

async function listSettings(admin = false) {
    const keys = admin
        ? Object.keys(editable)
        : publicKeys;

    const rows = await queryRows(
        `SELECT
            public_id AS publicId,
            setting_key AS settingKey,
            setting_group AS settingGroup,
            value_json AS value,
            value_type AS valueType,
            is_editable AS isEditable,
            row_version AS rowVersion
         FROM settings
         WHERE is_public = 1
           AND setting_key IN (
               ${keys.map(() => '?').join(', ')}
           )
         ORDER BY setting_group, setting_key`,
        keys,
    );

    return rows.map(row => ({
        ...row,
        value: decodeJson(row.value),
    }));
}

export function createPublicSettingsRouter() {
    const router = Router();

    router.get('/', async (req, res) => {
        const rows = await listSettings();

        const settings = Object.fromEntries(
            rows.map(row => [
                row.settingKey,
                row.value,
            ]),
        );

        return sendSuccess(res, settings);
    });

    return router;
}

export function createAdminSettingsRouter() {
    const router = Router();

    adminGuard(router);

    router.get(
        '/',
        requirePermission('settings', 'read'),
        async (req, res) => sendSuccess(
            res,
            await listSettings(true),
        ),
    );

    router.patch(
        '/:key',
        requirePermission('settings', 'manage'),
        requireJson,
        async (req, res) => {
            const key = req.params.key;

            if (!Object.hasOwn(editable, key)) {
                invalid('settingKey');
            }

            const input = parse(
                z.object({
                    value: editable[key],
                    reason: text(1000).optional(),
                }).strict(),
                req.body,
            );

            const result = await withTransaction(
                async connection => {
                    const row = required(await queryOne(
                        `SELECT
                            id,
                            public_id,
                            value_json,
                            is_editable,
                            is_public
                         FROM settings
                         WHERE setting_key = ?
                         FOR UPDATE`,
                        [key],
                        connection,
                    ));

                    if (
                        Number(row.is_editable) !== 1 ||
                        Number(row.is_public) !== 1
                    ) {
                        invalid('settingKey');
                    }

                    const previous = JSON.stringify(
                        decodeJson(row.value_json),
                    );

                    const next = JSON.stringify(input.value);

                    if (previous === next) {
                        return {
                            settingKey: key,
                            value: input.value,
                            changed: false,
                        };
                    }

                    await executeMutation(
                        `UPDATE settings
                         SET value_json = ?,
                             updated_by_admin_id = ?,
                             row_version = row_version + 1
                         WHERE id = ?`,
                        [
                            next,
                            req.auth.actorId,
                            row.id,
                        ],
                        connection,
                    );

                    await executeMutation(
                        `INSERT INTO setting_history (
                            public_id,
                            setting_id,
                            administrator_id,
                            previous_value,
                            new_value,
                            reason
                         ) VALUES (?, ?, ?, ?, ?, ?)`,
                        [
                            randomUUID(),
                            row.id,
                            req.auth.actorId,
                            previous,
                            next,
                            input.reason ?? null,
                        ],
                        connection,
                    );

                    await audit(
                        connection,
                        req.auth,
                        'settings',
                        row.public_id,
                        'update',
                    );

                    return {
                        settingKey: key,
                        value: input.value,
                        changed: true,
                    };
                },
            );

            return sendSuccess(res, result);
        },
    );

    return router;
}
