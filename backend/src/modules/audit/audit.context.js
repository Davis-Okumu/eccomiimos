import {
    normalizeAuditActor,
    normalizeAuditRequestId,
    normalizeAuditIpAddress,
} from './audit.policy.js';

const trustedContexts = new WeakSet();

function registerContext(context) {
    const frozen = Object.freeze(context);

    trustedContexts.add(frozen);

    return frozen;
}

export function createRequestAuditContext(request) {
    if (!request || typeof request !== 'object') {
        throw new TypeError('Invalid audit request context.');
    }

    const auth = request.auth;

    let actor;

    if (auth === null || auth === undefined) {
        actor = normalizeAuditActor({
            actorType: 'anonymous',
        });
    }
    else {
        if (
            !auth.sessionId ||
            !auth.actorId ||
            !['admin', 'client'].includes(auth.actorType)
        ) {
            throw new TypeError('Invalid authenticated audit context.');
        }

        actor = normalizeAuditActor({
            actorType: auth.actorType,

            administratorId: auth.actorType === 'admin'
                ? auth.actorId
                : null,

            clientId: auth.actorType === 'client'
                ? auth.actorId
                : null,
        });
    }

    return registerContext({
        ...actor,

        requestId: normalizeAuditRequestId(
            request.id ?? null,
        ),

        ipAddress: normalizeAuditIpAddress(
            request.ip ?? null,
        ),

        source: 'http',
    });
}

export function createSystemAuditContext() {
    return registerContext({
        ...normalizeAuditActor({
            actorType: 'system',
        }),

        requestId: null,
        ipAddress: null,
        source: 'system',
    });
}

export function assertAuditContext(context) {
    if (
        !context ||
        !trustedContexts.has(context)
    ) {
        throw new TypeError('Unrecognized audit context.');
    }

    return context;
}
