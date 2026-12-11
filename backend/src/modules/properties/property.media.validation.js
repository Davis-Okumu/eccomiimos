import { z } from 'zod';

import {
    validationErrorFromZod,
} from '../../errors/validation.error.js';

export const PROPERTY_MEDIA_ROLE = Object.freeze({
    GALLERY: 'gallery',
    FLOOR_PLAN: 'floor_plan',
    BROCHURE: 'brochure',
    VIDEO: 'video',
    DOCUMENT: 'document',
});

const imageTypes = Object.freeze([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/avif',
]);

const documentTypes = Object.freeze([
    'application/pdf',
]);

const videoTypes = Object.freeze([
    'video/mp4',
    'video/webm',
]);

const allowedTypes = Object.freeze({
    gallery: imageTypes,
    floor_plan: Object.freeze([
        ...imageTypes,
        ...documentTypes,
    ]),
    brochure: documentTypes,
    video: videoTypes,
    document: documentTypes,
});

const publicId = z.string()
    .uuid()
    .transform((value) => value.toLowerCase());

const rowVersion = z.string()
    .regex(/^[1-9][0-9]{0,19}$/)
    .refine((value) =>
        /^[1-9][0-9]{0,19}$/.test(value) &&
        BigInt(value) < 18446744073709551615n
    );

const attachmentSchema = z.object({
    mediaId: publicId,
    role: z.enum([
        'gallery',
        'floor_plan',
        'brochure',
        'video',
        'document',
    ]),
    isPrimary: z.boolean().default(false),
}).strict();

const replacementSchema = z.object({
    propertyRowVersion: rowVersion,
    attachments: z.array(attachmentSchema).max(100),
}).strict().superRefine((input, context) => {
    const seen = new Set();

    let primaryCount = 0;
    let galleryCount = 0;

    for (const [index, item] of input.attachments.entries()) {
        const key = item.mediaId;

        if (seen.has(key)) {
            context.addIssue({
                code: 'custom',
                path: ['attachments', index, 'mediaId'],
                message: 'Duplicate media attachment.',
            });
        }

        seen.add(key);

        if (item.role === PROPERTY_MEDIA_ROLE.GALLERY) {
            galleryCount++;
        }

        if (item.isPrimary) {
            primaryCount++;

            if (item.role !== PROPERTY_MEDIA_ROLE.GALLERY) {
                context.addIssue({
                    code: 'custom',
                    path: ['attachments', index, 'isPrimary'],
                    message: 'Only gallery images can be primary.',
                });
            }
        }
    }

    if (primaryCount > 1) {
        context.addIssue({
            code: 'custom',
            path: ['attachments'],
            message: 'Only one primary image is permitted.',
        });
    }

    if (galleryCount > 0 && primaryCount !== 1) {
        context.addIssue({
            code: 'custom',
            path: ['attachments'],
            message: 'A gallery requires one primary image.',
        });
    }
});

function parse(schema, input) {
    const result = schema.safeParse(input);

    if (!result.success) {
        throw validationErrorFromZod(result.error);
    }

    return result.data;
}

export function validatePropertyMediaPublicId(input) {
    return parse(publicId, input);
}

export function validatePropertyMediaReplacement(input) {
    return parse(replacementSchema, input);
}

export function isPropertyMediaMimeAllowed(role, mimeType) {
    return Object.hasOwn(allowedTypes, role) &&
        allowedTypes[role].includes(mimeType);
}

export function isPrivatePropertyMediaRole(role) {
    return role === PROPERTY_MEDIA_ROLE.DOCUMENT;
}

export function isPublicPropertyMediaRole(role) {
    return [
        PROPERTY_MEDIA_ROLE.GALLERY,
        PROPERTY_MEDIA_ROLE.FLOOR_PLAN,
        PROPERTY_MEDIA_ROLE.BROCHURE,
        PROPERTY_MEDIA_ROLE.VIDEO,
    ].includes(role);
}
