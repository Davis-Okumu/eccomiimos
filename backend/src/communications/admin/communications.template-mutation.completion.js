/**
 * Communications template mutation completion state.
 *
 * This module provides internal transaction bookkeeping.
 * It does not grant authorization, verify credentials,
 * persist audit events or activate HTTP endpoints.
 */

const states = new WeakMap();

const OPERATIONS = new Set([
    'create',
    'update',
    'activate',
    'deactivate',
]);

const PHASE = Object.freeze({
    INITIAL: 'initial',
    VERIFIED: 'verified',
    REJECTED: 'rejected',
    CONSUMED: 'consumed',
    AUDITED: 'audited',
    COMPLETED: 'completed',
});

function deny() {
    throw new Error(
        'Template mutation completion integrity failure.',
    );
}

function requireState(context) {
    const state = states.get(context);

    if (!state) {
        deny();
    }

    return state;
}

function requirePhase(context, expected) {
    const state = requireState(context);

    if (state.phase !== expected) {
        deny();
    }

    return state;
}

function assertBinding(context, state) {
    if (
        context.domain !== 'communication_templates' ||
        context.operation !== state.operation ||
        context.targetScope !== state.targetScope ||
        context.connection !== state.connection ||
        context.requestId !== state.requestId
    ) {
        deny();
    }
}

export function initializeTemplateMutationCompletion(
    context,
) {
    if (
        !context ||
        typeof context !== 'object' ||
        context.domain !== 'communication_templates' ||
        !OPERATIONS.has(context.operation) ||
        typeof context.targetScope !== 'string' ||
        !context.targetScope.startsWith(
            `communication_templates:${context.operation}:`,
        ) ||
        !context.connection ||
        states.has(context)
    ) {
        deny();
    }

    states.set(context, {
        operation: context.operation,
        targetScope: context.targetScope,
        requestId: context.requestId,
        connection: context.connection,
        phase: PHASE.INITIAL,
        auditResourceId: null,
        changed: null,
    });
}

export function recordTemplateCredentialVerification(
    context,
    verification,
) {
    const state = requirePhase(
        context,
        PHASE.INITIAL,
    );

    assertBinding(context, state);

    if (
        !verification ||
        typeof verification.verified !== 'boolean'
    ) {
        deny();
    }

    state.phase = verification.verified
        ? PHASE.VERIFIED
        : PHASE.REJECTED;
}

export function recordTemplateCredentialConsumption(
    context,
) {
    const state = requirePhase(
        context,
        PHASE.VERIFIED,
    );

    assertBinding(context, state);

    state.phase = PHASE.CONSUMED;
}

export function assertTemplateMutationWriteReady(
    context,
    connection,
) {
    const state = requirePhase(
        context,
        PHASE.CONSUMED,
    );

    assertBinding(context, state);

    if (connection !== state.connection) {
        deny();
    }

    return true;
}

export function recordTemplateAuditCompletion(
    context,
    receipt,
    connection,
) {
    const state = requirePhase(
        context,
        PHASE.CONSUMED,
    );

    assertBinding(context, state);

    if (
        connection !== state.connection ||
        receipt?.recorded !== true ||
        receipt.operation !== state.operation ||
        typeof receipt.changed !== 'boolean' ||
        typeof receipt.resourceId !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            receipt.resourceId,
        )
    ) {
        deny();
    }

    if (state.operation !== 'create') {
        const expectedTarget =
            state.targetScope.slice(
                `communication_templates:${state.operation}:`.length,
            );

        if (receipt.resourceId !== expectedTarget) {
            deny();
        }
    }

    state.auditResourceId = receipt.resourceId;
    state.changed = receipt.changed;
    state.phase = PHASE.AUDITED;
}

export function assertTemplateMutationCompletion(
    context,
    outcome,
) {
    const state = requireState(context);

    assertBinding(context, state);

    if (outcome?.success === false) {
        if (
            state.phase !== PHASE.REJECTED ||
            outcome.reason !==
                'credential_verification_failed'
        ) {
            deny();
        }

        state.phase = PHASE.COMPLETED;

        return true;
    }

    if (
        outcome?.success !== true ||
        state.phase !== PHASE.AUDITED ||
        outcome.changed !== state.changed ||
        outcome.template?.publicId !==
            state.auditResourceId
    ) {
        deny();
    }

    if (
        state.operation === 'create' &&
        (
            outcome.changed !== true ||
            outcome.template.active !== false
        )
    ) {
        deny();
    }

    if (
        state.operation === 'activate' &&
        outcome.template.active !== true
    ) {
        deny();
    }

    if (
        state.operation === 'deactivate' &&
        outcome.template.active !== false
    ) {
        deny();
    }

    state.phase = PHASE.COMPLETED;

    return true;
}

export function clearTemplateMutationCompletion(
    context,
) {
    states.delete(context);
}

export const TEMPLATE_MUTATION_COMPLETION_CAPABILITIES =
    Object.freeze({
        contextScopedState: true,
        operationBinding: true,
        targetBinding: true,
        requestBinding: true,
        connectionBinding: true,
        orderedCredentialVerification: true,
        orderedCredentialConsumption: true,
        orderedAuditCompletion: true,
        rejectedCredentialOutcomeSupported: true,
        auditResourceBinding: true,
        inactiveCreationEnforced: true,
        activationOutcomeEnforced: true,
        coordinatorIntegrationComplete: true,
        runtimeVerified: false,
        deliveryAuthorized: false,
    });