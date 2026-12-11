import {
    z,
    uuid,
    text,
    optionalText,
    invalid,
    queryOne,
    resolvePublicMedia,
} from '../pages/content.shared.js';

import {
    createContentRouters,
} from '../pages/content.service.js';

const schema = z.object({
    display_name: text(200),
    display_title: optionalText(150),
    body: text(10000),
    rating: z.number().int().min(1).max(5)
        .nullable().optional(),
    is_featured: z.boolean().optional(),
    mediaPublicId: uuid.nullable().optional(),
}).strict();

async function prepare(input, auth, connection) {
    const { mediaPublicId, ...data } = input;

    if (mediaPublicId !== undefined) {
        data.media_id = mediaPublicId
            ? (await resolvePublicMedia(
                mediaPublicId,
                connection,
            )).id
            : null;
    }

    return data;
}

async function validatePublication(row, connection) {
    if (!row.consent_at) {
        invalid('consent');
    }

    const testimonial = await queryOne(
        `SELECT display_name, body, media_id
         FROM testimonials
         WHERE id = ?`,
        [row.id],
        connection,
    );

    if (
        !testimonial?.display_name?.trim() ||
        !testimonial?.body?.trim()
    ) {
        invalid('body');
    }

    if (testimonial.media_id) {
        const media = await queryOne(
            `SELECT id
             FROM media
             WHERE id = ?
               AND visibility = 'public'
               AND status = 'active'
               AND archived_at IS NULL
               AND uploaded_by_client_id IS NULL
               AND storage_provider = 'local'
               AND mime_type IN (
                   'image/jpeg', 'image/png', 'image/webp'
               )
             FOR UPDATE`,
            [testimonial.media_id],
            connection,
        );

        if (!media) {
            invalid('mediaPublicId');
        }
    }
}

function build() {
    return createContentRouters({
        resource: 'testimonials',
        schema,
        prepare,
        validatePublication,
    });
}

export function createAdminTestimonialsRouter() {
    return build().admin;
}

export function createPublicTestimonialsRouter() {
    return build().public;
}
