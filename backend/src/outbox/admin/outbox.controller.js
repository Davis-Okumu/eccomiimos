import {
    listAdministratorOutboxEvents,
    getAdministratorOutboxEvent,
    getAdministratorOutboxSummary,
    getAdministratorOutboxHealth,
    getAdministratorOutboxCapabilities,
} from '../outbox.inspection.service.js';

import {
    createRequestAuditContext,
} from '../../modules/audit/audit.context.js';

import {
    recordTrustedAuditEvent,
} from '../../modules/audit/audit.service.js';

import {
    AUDIT_ACTION,
    AUDIT_OUTCOME,
    AUDIT_SEVERITY,
} from '../../constants/audit.constants.js';

import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    assertOutboxPublicId,
} from '../outbox.policy.js';

import {
    sendSuccess,
} from '../../utils/response.utils.js';

const INSPECTION_OPERATIONS = Object.freeze({
    LIST: Object.freeze({
        resourceType: 'outbox_events',
        requiresResourceId: false,
    }),

    DETAIL: Object.freeze({
        resourceType: 'outbox_event',
        requiresResourceId: true,
    }),

    SUMMARY: Object.freeze({
        resourceType: 'outbox_summary',
        requiresResourceId: false,
    }),

    HEALTH: Object.freeze({
        resourceType: 'outbox_health',
        requiresResourceId: false,
    }),

    CAPABILITIES: Object.freeze({
        resourceType: 'outbox_capabilities',
        requiresResourceId: false,
    }),
});

/**
 * Create the trusted audit context before accessing
 * the inspection service.
 *
 * Request body, query parameters and headers cannot
 * override the audit actor or request correlation.
 */
function createInspectionAuditContext(req, res) {
    res.setHeader('Cache-Control', 'no-store');

    if (
        req.auth?.actorType !== 'admin' ||
        !req.auth.actorId ||
        !req.auth.sessionId
    ) {
        throw new AuthorizationError();
    }

    const context = createRequestAuditContext(req);

    if (context.actorType !== 'admin') {
        throw new AuthorizationError();
    }

    return context;
}

/**
 * Mandatory append-only recording for successful
 * administrator inspection operations.
 *
 * Only predefined resource types and the validated
 * public event identifier are accepted.
 *
 * No raw query, cursor, event payload, lease token,
 * credentials or response object enters audit metadata.
 */
async function recordInspectionAudit(
    context,
    operation,
    resourceId = null,
) {
    if (
        !Object.values(INSPECTION_OPERATIONS)
            .includes(operation)
    ) {
        throw new TypeError(
            'Unsupported outbox inspection operation.',
        );
    }

    let normalizedResourceId = null;

    if (operation.requiresResourceId) {
        normalizedResourceId =
            assertOutboxPublicId(resourceId);
    } else if (resourceId !== null) {
        throw new TypeError(
            'Unexpected outbox inspection resource identity.',
        );
    }

    const result = await recordTrustedAuditEvent(
        context,
        {
            action: AUDIT_ACTION.OUTBOX_INSPECTION,
            resourceType: operation.resourceType,
            resourceId: normalizedResourceId,
            outcome: AUDIT_OUTCOME.SUCCESS,
            severity: AUDIT_SEVERITY.INFO,
            metadata: {},
        },
    );

    if (
        !result ||
        result.affectedRows !== 1
    ) {
        throw new Error(
            'Required outbox inspection audit was not recorded.',
        );
    }
}

/**
 * The audit must complete before a successful response
 * is returned. Audit failures propagate to the existing
 * application error handling middleware.
 */
async function sendAuditedResult({
    res,
    context,
    operation,
    result,
    resourceId = null,
}) {
    await recordInspectionAudit(
        context,
        operation,
        resourceId,
    );

    return sendSuccess(res, result);
}

export async function listOutboxEventsController(req, res) {
    const context =
        createInspectionAuditContext(req, res);

    const result = await listAdministratorOutboxEvents({
        auth: req.auth,
        query: req.validated.query,
    });

    return sendAuditedResult({
        res,
        context,
        operation: INSPECTION_OPERATIONS.LIST,
        result,
    });
}

export async function getOutboxEventController(req, res) {
    const context =
        createInspectionAuditContext(req, res);

    const result = await getAdministratorOutboxEvent({
        auth: req.auth,
        publicId: req.validated.params.publicId,
    });

    return sendAuditedResult({
        res,
        context,
        operation: INSPECTION_OPERATIONS.DETAIL,
        resourceId: result.publicId,
        result,
    });
}

export async function getOutboxSummaryController(req, res) {
    const context =
        createInspectionAuditContext(req, res);

    const result = await getAdministratorOutboxSummary({
        auth: req.auth,
    });

    return sendAuditedResult({
        res,
        context,
        operation: INSPECTION_OPERATIONS.SUMMARY,
        result,
    });
}

export async function getOutboxHealthController(req, res) {
    const context =
        createInspectionAuditContext(req, res);

    const result = await getAdministratorOutboxHealth({
        auth: req.auth,
    });

    return sendAuditedResult({
        res,
        context,
        operation: INSPECTION_OPERATIONS.HEALTH,
        result,
    });
}

export async function getOutboxCapabilitiesController(req, res) {
    const context =
        createInspectionAuditContext(req, res);

    const result = await getAdministratorOutboxCapabilities({
        auth: req.auth,
    });

    return sendAuditedResult({
        res,
        context,
        operation: INSPECTION_OPERATIONS.CAPABILITIES,
        result,
    });
}