const definitions = Object.freeze({
    property: Object.freeze({
        table: 'properties',
        linkTable: 'property_documents',
        foreignKey: 'property_id',
        permission: 'properties',
        owned: false,
        directField: 'propertyId',
        documentRole: true,
    }),

    project: Object.freeze({
        table: 'projects',
        linkTable: 'project_documents',
        foreignKey: 'project_id',
        permission: 'projects',
        owned: true,
        directField: 'projectId',
        documentRole: false,
    }),

    contract: Object.freeze({
        table: 'contracts',
        linkTable: 'contract_documents',
        foreignKey: 'contract_id',
        permission: 'contracts',
        owned: true,
        directField: 'contractId',
        documentRole: false,
    }),

    invoice: Object.freeze({
        table: 'invoices',
        linkTable: 'invoice_documents',
        foreignKey: 'invoice_id',
        permission: 'invoices',
        owned: true,
        directField: null,
        documentRole: false,
    }),
});

export const DOCUMENT_RELATIONSHIP_TYPES =
    Object.freeze(Object.keys(definitions));

export function relationshipDefinition(type) {
    if (
        typeof type !== 'string' ||
        !Object.prototype.hasOwnProperty.call(
            definitions,
            type,
        )
    ) {
        throw new TypeError(
            'Unsupported document relationship.',
        );
    }

    return definitions[type];
}

function sameId(left, right) {
    return left != null &&
        right != null &&
        String(left) === String(right);
}

export function assertRelationshipAllowed({
    type,
    document,
    target,
    evidenceProtected,
    operation,
}) {
    const definition =
        relationshipDefinition(type);

    if (
        !document ||
        !target ||
        document.status !== 'active' ||
        document.archivedAt !== null ||
        document.visibility !== 'private' ||
        evidenceProtected !== false ||
        !['link', 'unlink'].includes(operation)
    ) {
        throw new Error(
            'Document relationship mutation rejected.',
        );
    }

    if (
        definition.owned &&
        !sameId(
            document.clientId,
            target.clientId,
        )
    ) {
        throw new Error(
            'Document and resource ownership must match.',
        );
    }

    if (
        definition.directField &&
        document[definition.directField] != null &&
        !sameId(
            document[definition.directField],
            target.id,
        )
    ) {
        throw new Error(
            'Conflicting primary document relationship.',
        );
    }

    if (
        operation === 'unlink' &&
        definition.directField &&
        sameId(
            document[definition.directField],
            target.id,
        )
    ) {
        throw new Error(
            'Primary relationships require separate review.',
        );
    }

    return true;
}
