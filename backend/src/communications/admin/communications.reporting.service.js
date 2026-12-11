import {
    withTransaction,
    TRANSACTION_ISOLATION_LEVELS,
} from '../../database/transaction.js';

import {
    assertAuditContext,
} from '../../modules/audit/audit.context.js';

import {
    AuthorizationError,
} from '../../errors/authorization.error.js';

import {
    listReportingTemplates,
    inspectReportingTemplate,
    listReportingMessages,
    inspectReportingMessage,
    getReportingStatistics,
} from './communications.reporting.repository.js';

const TRANSACTION_OPTIONS = Object.freeze({
    isolationLevel:
        TRANSACTION_ISOLATION_LEVELS.READ_COMMITTED,
});

const REPORTING_ENABLED = false;

const OPERATIONS = Object.freeze({
    TEMPLATE_LIST: 'template_list',
    TEMPLATE_INSPECT: 'template_inspect',
    MESSAGE_LIST: 'message_list',
    MESSAGE_INSPECT: 'message_inspect',
    STATISTICS: 'statistics',
});

function assertAdministrator(auth, auditContext) {
    if (
        !auth ||
        auth.actorType !== 'admin' ||
        !auth.actorId ||
        !auth.sessionId ||
        auth.mustChangePassword !== false ||
        auth.mfaVerified !== true
    ) {
        throw new AuthorizationError();
    }

    assertAuditContext(auditContext);

    if (auditContext.actorType !== 'admin') {
        throw new AuthorizationError();
    }
}

/**
 * Authorization and audit adapters must be supplied
 * by the trusted server composition layer.
 *
 * No request data may supply either adapter.
 */
export function createCommunicationsReportingService({
    authorizeReporting,
    recordReportingAudit,
} = {}) {
    if (
        typeof authorizeReporting !== 'function' ||
        typeof recordReportingAudit !== 'function'
    ) {
        throw new TypeError(
            'Trusted reporting adapters are required.',
        );
    }

    async function execute(
        operation,
        auth,
        auditContext,
        resourcePublicId,
        callback,
    ) {
        if (REPORTING_ENABLED !== true) {
            throw new Error(
                'Communications reporting remains locked.',
            );
        }

        assertAdministrator(auth, auditContext);

        return withTransaction(
            async (connection) => {
                const authorization =
                    await authorizeReporting(
                        {
                            operation,
                            auth,
                            auditContext,
                        },
                        connection,
                    );

                if (
                    authorization?.authorized !== true
                ) {
                    throw new AuthorizationError();
                }

                const result = await callback(connection);

                const audit = await recordReportingAudit(
                    {
                        operation,
                        auth,
                        auditContext,
                        resourcePublicId,
                    },
                    connection,
                );

                if (audit?.recorded !== true) {
                    throw new Error(
                        'Reporting audit was not recorded.',
                    );
                }

                return result;
            },
            TRANSACTION_OPTIONS,
        );
    }

    function listTemplates(input, auth, auditContext) {
        return execute(
            OPERATIONS.TEMPLATE_LIST,
            auth,
            auditContext,
            null,
            connection =>
                listReportingTemplates(input, connection),
        );
    }

    function inspectTemplate(publicId, auth, auditContext) {
        return execute(
            OPERATIONS.TEMPLATE_INSPECT,
            auth,
            auditContext,
            publicId,
            connection =>
                inspectReportingTemplate(publicId, connection),
        );
    }

    function listMessages(input, auth, auditContext) {
        return execute(
            OPERATIONS.MESSAGE_LIST,
            auth,
            auditContext,
            null,
            connection =>
                listReportingMessages(input, connection),
        );
    }

    function inspectMessage(publicId, auth, auditContext) {
        return execute(
            OPERATIONS.MESSAGE_INSPECT,
            auth,
            auditContext,
            publicId,
            connection =>
                inspectReportingMessage(publicId, connection),
        );
    }

    function statistics(input, auth, auditContext) {
        return execute(
            OPERATIONS.STATISTICS,
            auth,
            auditContext,
            null,
            connection =>
                getReportingStatistics(input, connection),
        );
    }

    return Object.freeze({
        listTemplates,
        inspectTemplate,
        listMessages,
        inspectMessage,
        statistics,
    });
}

export const COMMUNICATIONS_REPORTING_CAPABILITIES =
    Object.freeze({
        templateMetadataListing: true,
        templateMetadataInspection: true,
        messageListing: true,
        messageInspection: true,
        groupedMessageStatistics: true,
        boundedPagination: true,
        recipientDisclosure: false,
        payloadDisclosure: false,
        providerDispatch: false,
        templateMutation: false,
        concreteAuthorizationAdapter: true,
        concreteAuditAdapter: true,
        activationReady: false,
        runtimeVerified: false,
    });
