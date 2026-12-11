import {
    assertAuditServiceActor,
} from './audit-authorization.service.js';

import {
    normalizeAuditRequestId,
    normalizeAuditIpAddress,
} from './audit.policy.js';

import {
    sendSuccess,
    sendCreated,
    sendPaginated,
} from '../../utils/response.utils.js';

/**
 * Shared HTTP controller infrastructure for the audit module.
 *
 * Controllers consume authenticated server context and
 * schema-validated request values only.
 *
 * Business authorization, ownership enforcement, credential
 * verification, transaction management and audit recording
 * remain the responsibility of the service layer.
 */

export const AUDIT_CONTROLLER_POLICY = Object.freeze({
    actorTypes: Object.freeze([
        'admin',
        'client',
    ]),
    validatedSources: Object.freeze([
        'body',
        'query',
        'params',
    ]),
    credentials: Object.freeze([
        'reasonCode',
        'currentPassword',
        'code',
    ]),
    rawRequestFallbackEnabled: false,
    automaticDisposalEnabled: false,
});

function assertRequestObject(req) {
    if (!req || typeof req !== 'object') {
        throw new TypeError(
            'An HTTP request object is required.',
        );
    }
}

function assertRecord(value, description) {
    if (
        !value ||
        typeof value !== 'object' ||
        Array.isArray(value)
    ) {
        throw new TypeError(
            `${description} must be an object.`,
        );
    }

    const prototype = Object.getPrototypeOf(value);

    if (
        prototype !== Object.prototype &&
        prototype !== null
    ) {
        throw new TypeError(
            `${description} must be a plain object.`,
        );
    }

    return value;
}

function readOwnValue(record, key) {
    const descriptor = Object.getOwnPropertyDescriptor(
        record,
        key,
    );

    if (!descriptor) {
        return undefined;
    }

    if (!Object.hasOwn(descriptor, 'value')) {
        throw new TypeError(
            'Accessor properties are not supported.',
        );
    }

    return descriptor.value;
}

function assertRequiredString(value, description) {
    if (
        typeof value !== 'string' ||
        value.length === 0
    ) {
        throw new TypeError(
            `${description} is required.`,
        );
    }

    return value;
}

function copyValidatedRecord(value, description) {
    const record = assertRecord(
        value,
        description,
    );

    const result = Object.create(null);

    for (const key of Object.keys(record)) {
        if (
            key === '__proto__' ||
            key === 'prototype' ||
            key === 'constructor'
        ) {
            throw new TypeError(
                'Unsupported validated property.',
            );
        }

        result[key] = readOwnValue(
            record,
            key,
        );
    }

    return result;
}

/**
 * Verify the expected authenticated actor interface.
 *
 * Return the original server-created authentication object
 * because downstream services require its full session and
 * authentication state.
 */
export function getAuditControllerAuth(
    req,
    actorType,
) {
    assertRequestObject(req);

    if (
        !AUDIT_CONTROLLER_POLICY.actorTypes.includes(
            actorType,
        )
    ) {
        throw new TypeError(
            'Unsupported audit controller actor type.',
        );
    }

    const auth = req.auth;

    assertAuditServiceActor(
        auth,
        actorType,
    );

    return auth;
}

/**
 * Obtain authenticated identity and server-controlled
 * request metadata.
 *
 * Do not read identity, request IDs or IP addresses from
 * request bodies, query parameters or arbitrary headers.
 */
export function getAuditRequestContext(
    req,
    actorType,
) {
    const auth = getAuditControllerAuth(
        req,
        actorType,
    );

    const requestId = normalizeAuditRequestId(
        req.id,
    );

    if (!requestId) {
        throw new TypeError(
            'Server request ID is required.',
        );
    }

    if (
        req.context?.requestId !== requestId
    ) {
        throw new TypeError(
            'Server request context is inconsistent.',
        );
    }

    const ipAddress = normalizeAuditIpAddress(
        req.ip ?? null,
    );

    return {
        auth,
        requestId,
        ipAddress,
    };
}

/**
 * Require a successfully validated request source.
 *
 * Missing validation is an HTTP integration error.
 * Never fall back to unvalidated request data.
 */
export function getAuditValidatedInput(
    req,
    source,
) {
    assertRequestObject(req);

    if (
        !AUDIT_CONTROLLER_POLICY.validatedSources.includes(
            source,
        )
    ) {
        throw new TypeError(
            'Unsupported audit validation source.',
        );
    }

    const validated = assertRecord(
        req.validated,
        'Validated request',
    );

    const value = readOwnValue(
        validated,
        source,
    );

    if (value === undefined) {
        throw new TypeError(
            `Validated request ${source} is required.`,
        );
    }

    return copyValidatedRecord(
        value,
        `Validated request ${source}`,
    );
}

/**
 * Retrieve the public identifier from validated route
 * parameters.
 *
 * UUID format validation is performed by the route schema.
 */
export function getAuditPublicId(req) {
    const params = getAuditValidatedInput(
        req,
        'params',
    );

    return assertRequiredString(
        params.publicId,
        'Validated public identifier',
    );
}

/**
 * Extract privileged mutation credentials explicitly.
 *
 * Never trim or otherwise transform the current password.
 * Credential verification remains inside the service layer.
 */
export function getAuditMutationCredentials(req) {
    const body = getAuditValidatedInput(
        req,
        'body',
    );

    return {
        reasonCode: assertRequiredString(
            body.reasonCode,
            'Mutation reason code',
        ),
        currentPassword: assertRequiredString(
            body.currentPassword,
            'Current password',
        ),
        code: assertRequiredString(
            body.code,
            'MFA verification code',
        ),
    };
}

/**
 * Construct the privileged administrator mutation context.
 *
 * No customer interface can use this helper to construct
 * an administrator mutation context.
 */
export function getAuditMutationContext(req) {
    return {
        ...getAuditRequestContext(
            req,
            'admin',
        ),
        ...getAuditMutationCredentials(req),
    };
}

/**
 * Separate pagination values from validated list filters.
 *
 * This supports services that accept separate pagination
 * and filter arguments instead of a combined query object.
 */
export function splitAuditListQuery(req) {
    const query = getAuditValidatedInput(
        req,
        'query',
    );

    const {
        page,
        limit,
        ...remaining
    } = query;

    if (
        !Number.isSafeInteger(page) ||
        page < 1 ||
        !Number.isSafeInteger(limit) ||
        limit < 1
    ) {
        throw new TypeError(
            'Validated pagination values are required.',
        );
    }

    const filters = Object.create(null);

    for (const key of Object.keys(remaining)) {
        const value = readOwnValue(
            remaining,
            key,
        );

        if (value !== undefined) {
            filters[key] = value;
        }
    }

    return {
        pagination: {
            page,
            limit,
        },
        filters,
    };
}

/**
 * Return a paginated collection using the existing
 * application response envelope.
 */
export function sendAuditCollection(
    res,
    result,
) {
    assertRecord(
        result,
        'Audit collection result',
    );

    if (!Array.isArray(result.items)) {
        throw new TypeError(
            'Audit collection items must be an array.',
        );
    }

    assertRecord(
        result.pagination,
        'Audit collection pagination',
    );

    return sendPaginated(
        res,
        result.items,
        result.pagination,
    );
}

/**
 * Return a service-produced result.
 *
 * Services are responsible for selecting and serializing
 * fields appropriate to the authenticated actor.
 */
export function sendAuditResult(
    res,
    result,
) {
    if (result === undefined) {
        throw new TypeError(
            'Audit operation result is required.',
        );
    }

    return sendSuccess(
        res,
        result,
    );
}

/**
 * Return a newly created resource using HTTP 201.
 *
 * Resource location is optional and must be supplied by
 * the controller, not taken from unvalidated user input.
 */
export function sendAuditCreated(
    res,
    result,
    location,
) {
    if (
        result === undefined ||
        result === null
    ) {
        throw new TypeError(
            'Created audit resource is required.',
        );
    }

    return sendCreated(
        res,
        result,
        location,
    );
}
