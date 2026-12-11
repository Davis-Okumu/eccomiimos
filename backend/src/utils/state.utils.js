export function getAllowedTransitions(
    currentStatus,
    transitionMap,
) {
    if (
        typeof currentStatus !== 'string' ||
        !transitionMap ||
        !Object.hasOwn(transitionMap, currentStatus)
    ) {
        return [];
    }

    const transitions = transitionMap[currentStatus];

    if (!Array.isArray(transitions)) {
        throw new TypeError('Invalid transition definition.');
    }

    return [...transitions];
}

export function canTransition(
    currentStatus,
    targetStatus,
    transitionMap,
) {
    if (
        typeof targetStatus !== 'string' ||
        currentStatus === targetStatus
    ) {
        return false;
    }

    return getAllowedTransitions(
        currentStatus,
        transitionMap,
    ).includes(targetStatus);
}

export function assertStatusTransition(
    currentStatus,
    targetStatus,
    transitionMap,
) {
    if (
        !canTransition(
            currentStatus,
            targetStatus,
            transitionMap,
        )
    ) {
        const error = new Error(
            'The requested status transition is not permitted.',
        );

        error.code = 'INVALID_STATE_TRANSITION';

        throw error;
    }

    return targetStatus;
}

export function isTerminalStatus(
    currentStatus,
    transitionMap,
) {
    if (
        !transitionMap ||
        !Object.hasOwn(transitionMap, currentStatus)
    ) {
        return false;
    }

    return getAllowedTransitions(
        currentStatus,
        transitionMap,
    ).length === 0;
}
