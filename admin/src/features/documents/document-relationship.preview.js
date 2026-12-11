export const RELATIONSHIP_EXAMPLES =
    Object.freeze({
        property: Object.freeze([
            'Example residential property',
            'Example commercial property',
        ]),

        project: Object.freeze([
            'Example house construction',
            'Example renovation project',
        ]),

        contract: Object.freeze([
            'Example construction contract',
        ]),

        invoice: Object.freeze([
            'Example construction invoice',
        ]),
    });

export function mutateRelationshipPreview(
    document,
    operation,
    input,
) {
    if (
        document.status !== 'active' ||
        document.evidenceProtected ||
        !['link', 'unlink'].includes(operation)
    ) {
        throw new Error(
            'Sample relationship modification is unavailable.',
        );
    }

    if (
        !Object.prototype.hasOwnProperty.call(
            RELATIONSHIP_EXAMPLES,
            input.type,
        ) ||
        !RELATIONSHIP_EXAMPLES[input.type].includes(
            input.target,
        )
    ) {
        throw new Error(
            'Choose an illustrative linked resource.',
        );
    }

    const relationships =
        document.relationships ?? [];

    const matches = item =>
        item.type === input.type &&
        item.target === input.target;

    if (operation === 'unlink') {
        return {
            ...document,
            relationships:
                relationships.filter(
                    item => !matches(item),
                ),
        };
    }

    if (relationships.some(matches)) {
        return document;
    }

    return {
        ...document,

        relationships: [
            ...relationships,
            {
                type: input.type,
                target: input.target,
            },
        ],
    };
}
