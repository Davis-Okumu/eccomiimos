import {
    mutateRelationshipPreview,
} from './document-relationship.preview.js';

const now = () => new Date().toISOString();

export function createDocumentPreview() {
    return [
        {
            id: 'sample-agreement',
            title: 'Sample property reservation agreement',
            documentType: 'agreement',
            description: 'Illustrative reservation document.',
            status: 'active',
            createdAt: '2026-11-20T10:00:00Z',
            versionNumber: 1,
            evidenceProtected: false,
            versions: [{
                number: 1,
                createdAt: '2026-11-20T10:00:00Z',
                notes: 'Initial sample version',
            }],
            grants: [],
        },
        {
            id: 'sample-project',
            title: 'Sample project construction report',
            documentType: 'project_document',
            description: 'Illustrative construction report.',
            status: 'active',
            createdAt: '2026-11-24T10:00:00Z',
            versionNumber: 2,
            evidenceProtected: false,
            versions: [
                {
                    number: 2,
                    createdAt: '2026-11-24T10:00:00Z',
                    notes: 'Revised report',
                },
                {
                    number: 1,
                    createdAt: '2026-11-20T10:00:00Z',
                    notes: 'Initial report',
                },
            ],
            grants: [{
                client: 'Example customer A',
                canDownload: true,
                revoked: false,
            }],
        },
        {
            id: 'sample-evidence',
            title: 'Sample protected property document',
            documentType: 'property_document',
            description:
                'Example of a document registered as commercial evidence.',
            status: 'active',
            createdAt: '2026-11-26T10:00:00Z',
            versionNumber: 1,
            evidenceProtected: true,
            versions: [{
                number: 1,
                createdAt: '2026-11-26T10:00:00Z',
                notes: 'Protected illustrative version',
            }],
            grants: [],
        },
    ];
}

export function mutateDocumentPreview(
    document,
    operation,
    input = {},
) {
    if (
        !document ||
        document.status !== 'active'
    ) {
        throw new Error(
            'Archived documents cannot be modified.',
        );
    }

    const protectedOperations = [
        'edit',
        'replace',
        'archive',
    ];

    if (
        document.evidenceProtected &&
        protectedOperations.includes(operation)
    ) {
        throw new Error(
            'Protected commercial evidence cannot be modified.',
        );
    }

    if (
        operation === 'link' ||
        operation === 'unlink'
    ) {
        return mutateRelationshipPreview(
            document,
            operation,
            input,
        );
    }

    switch (operation) {

        case 'edit': {
            const title = String(
                input.title || '',
            ).trim();

            const description = String(
                input.description || '',
            ).trim();

            if (
                !title ||
                title.length > 255 ||
                description.length > 5000
            ) {
                throw new Error(
                    'Invalid sample document metadata.',
                );
            }

            return {
                ...document,
                title,
                description,
            };
        }

        case 'replace':
            return {
                ...document,

                versionNumber:
                    document.versionNumber + 1,

                versions: [
                    {
                        number:
                            document.versionNumber + 1,
                        createdAt: now(),
                        notes:
                            input.notes ||
                            'Sample replacement',
                    },
                    ...document.versions,
                ],

                grants: document.grants.map(grant => ({
                    ...grant,
                    revoked: true,
                })),
            };

        case 'archive':
            return {
                ...document,
                status: 'archived',

                grants: document.grants.map(grant => ({
                    ...grant,
                    revoked: true,
                })),
            };

        case 'grant': {
            if (
                ![
                    'Example customer A',
                    'Example customer B',
                ].includes(input.client) ||
                typeof input.canDownload !== 'boolean'
            ) {
                throw new Error(
                    'Select a sample customer.',
                );
            }

            return {
                ...document,

                grants: [
                    ...document.grants.filter(
                        grant =>
                            grant.client !== input.client,
                    ),
                    {
                        client: input.client,
                        canDownload: input.canDownload,
                        revoked: false,
                    },
                ],
            };
        }

        case 'revoke':
            return {
                ...document,

                grants: document.grants.map(grant =>
                    grant.client === input.client
                        ? { ...grant, revoked: true }
                        : grant,
                ),
            };

        default:
            throw new Error(
                'Unsupported document operation.',
            );
    }
}
