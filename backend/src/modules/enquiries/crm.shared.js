export {
    z,
    randomUUID,
    queryRows,
    queryOne,
    executeMutation,
    withTransaction,
    requirePermission,
    requireJson,
    sendSuccess,
    sendCreated,
    sendPaginated,
    uuid,
    text,
    optionalText,
    pageSchema,
    parse,
    invalid,
    required,
    adminGuard,
    clientGuard,
    publicId,
    reference,
    audit,
    paginate,
    sendList,
} from '../construction/construction.shared.js';

import {
    z,
    text,
} from '../construction/construction.shared.js';

export const contactFields = {
    contactName: text(200),

    contactEmail: z.string()
        .trim()
        .email()
        .max(254)
        .nullable()
        .optional(),

    contactPhone: text(32)
        .nullable()
        .optional(),
};

export function hasContact(input) {
    return Boolean(
        input.contactEmail ||
        input.contactPhone
    );
}

export const prioritySchema = z.enum([
    'low',
    'normal',
    'high',
    'urgent',
]);

export const interestSchema = z.enum([
    'property',
    'construction',
    'general',
]);

export function actorId(auth, type) {
    return auth?.actorType === type
        ? auth.actorId
        : null;
}