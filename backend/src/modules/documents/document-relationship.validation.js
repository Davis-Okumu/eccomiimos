import { z } from 'zod';

import {
    uuid,
    listSchema,
} from '../invoices/finance.shared.js';

import {
    documentRowVersionSchema,
} from './document.validation.js';

import {
    DOCUMENT_RELATIONSHIP_TYPES,
} from './document-relationship.policy.js';

const relationshipType = z.enum(
    DOCUMENT_RELATIONSHIP_TYPES,
);

export const documentRelationshipsQuerySchema =
    listSchema.extend({
        type: relationshipType,
    }).strict();

export const modifyDocumentRelationshipSchema =
    z.object({
        type: relationshipType,
        targetPublicId: uuid,
        expectedRowVersion:
            documentRowVersionSchema,
        operation: z.enum([
            'link',
            'unlink',
        ]),
    }).strict();
