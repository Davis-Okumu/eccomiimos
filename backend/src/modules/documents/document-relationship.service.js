import {
    withTransaction,
} from '../../database/index.js';

import {
    NotFoundError,
} from '../../errors/index.js';

import {
    assertAdmin,
    invalid,
    auditFinance,
} from '../invoices/finance.shared.js';

import {
    hasCommercialEvidence,
} from './document-lifecycle.repository.js';

import {
    assertCurrentDocumentVersion,
} from './document-lifecycle.policy.js';

import {
    relationshipDefinition,
    assertRelationshipAllowed,
} from './document-relationship.policy.js';

import {
    lockRelationshipDocument,
    lockRelationshipTarget,
    findRelationship,
    insertRelationship,
    removeRelationship,
    bumpRelationshipVersion,
    listRelationships,
} from './document-relationship.repository.js';

async function requireDocument(
    publicId,
    executor,
) {
    const document =
        await lockRelationshipDocument(
            publicId,
            executor,
        );

    if (!document) {
        throw new NotFoundError(
            'Document not found.',
        );
    }

    return document;
}

export async function getDocumentRelationships(
    publicId,
    input,
    auth,
) {
    const definition =
        relationshipDefinition(input.type);

    assertAdmin(auth, 'documents', 'read');

    assertAdmin(
        auth,
        definition.permission,
        'read',
    );

    return withTransaction(async connection => {
        const document = await requireDocument(
            publicId,
            connection,
        );

        return listRelationships({
            type: input.type,
            documentId: document.id,
            page: input.page,
            limit: input.limit,
        }, connection);
    });
}

export async function modifyDocumentRelationship(
    publicId,
    input,
    auth,
) {
    const definition =
        relationshipDefinition(input.type);

    assertAdmin(auth, 'documents', 'update');

    assertAdmin(
        auth,
        definition.permission,
        'read',
    );

    assertAdmin(
        auth,
        definition.permission,
        'update',
    );

    return withTransaction(async connection => {
        const document = await requireDocument(
            publicId,
            connection,
        );

        const target = await lockRelationshipTarget(
            input.type,
            input.targetPublicId,
            connection,
        );

        if (!target) {
            throw new NotFoundError(
                'Related resource not found.',
            );
        }

        const protectedEvidence =
            await hasCommercialEvidence(
                document.id,
                connection,
            );

        try {
            assertCurrentDocumentVersion(
                document,
                input.expectedRowVersion,
            );

            assertRelationshipAllowed({
                type: input.type,
                document,
                target,
                evidenceProtected: protectedEvidence,
                operation: input.operation,
            });
        } catch {
            invalid('relationship');
        }

        const existing = await findRelationship(
            input.type,
            document.id,
            target.id,
            connection,
        );

        const changed =
            input.operation === 'link'
                ? !existing
                : Boolean(existing);

        if (!changed) {
            return {
                documentPublicId: publicId,
                targetPublicId: target.publicId,
                type: input.type,
                linked: input.operation === 'link',
                rowVersion: document.rowVersion,
                changed: false,
                accessGranted: false,
            };
        }

        const mutation = {
            type: input.type,
            documentId: document.id,
            targetId: target.id,
            documentRole: 'supporting_document',
        };

        const result =
            input.operation === 'link'
                ? await insertRelationship(
                    mutation,
                    connection,
                )
                : await removeRelationship(
                    mutation,
                    connection,
                );

        if (result.affectedRows !== 1) {
            invalid('relationship');
        }

        const updated =
            await bumpRelationshipVersion(
                document.id,
                document.rowVersion,
                connection,
            );

        if (updated.affectedRows !== 1) {
            invalid('expectedRowVersion');
        }

        await auditFinance({
            auth,
            action: 'update',
            resource: 'documents',
            publicId,
            executor: connection,
        });

        return {
            documentPublicId: publicId,
            targetPublicId: target.publicId,
            type: input.type,
            linked: input.operation === 'link',
            rowVersion: (
                BigInt(document.rowVersion) + 1n
            ).toString(),
            changed: true,
            accessGranted: false,
        };
    });
}
