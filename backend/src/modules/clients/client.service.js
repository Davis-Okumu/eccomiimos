import {
    withTransaction,
} from '../../database/index.js';

import {
    NotFoundError,
    AuthorizationError,
} from '../../errors/index.js';

import {
    recordAuditEvent,
} from '../audit/audit.service.js';

import {
    insertClient,
    findClient,
    findOwnClient,
} from './client.repository.js';

export async function createManagedClient(input, auth) {
    if (auth?.actorType !== 'admin' || !auth.actorId) {
        throw new AuthorizationError();
    }

    return withTransaction(async (connection) => {
        const client = await insertClient(
            input,
            auth.actorId,
            connection,
        );

        await recordAuditEvent({
            auth,
            action: 'create',
            resourceType: 'clients',
            resourceId: client.publicId,
            outcome: 'success',
            severity: 'info',
        }, connection);

        return client;
    });
}

export async function getManagedClient(publicId) {
    const client = await findClient(publicId);

    if (!client) {
        throw new NotFoundError();
    }

    return client;
}

export async function getOwnClient(auth) {
    if (auth?.actorType !== 'client' || !auth.actorId) {
        throw new AuthorizationError();
    }

    const client = await findOwnClient(auth.actorId);

    if (!client) {
        throw new NotFoundError();
    }

    return client;
}
