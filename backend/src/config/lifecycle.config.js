const state = {
    phase: 'starting',
    startedAt: null,
};

export function markApplicationReady() {
    if (state.phase !== 'starting') {
        throw new Error('Invalid application lifecycle transition.');
    }

    state.phase = 'ready';
    state.startedAt = new Date().toISOString();
}

export function markApplicationStopping() {
    state.phase = 'stopping';
}

export function markApplicationStopped() {
    state.phase = 'stopped';
}

export function getApplicationLifecycle() {
    return Object.freeze({
        ...state,
    });
}

export function isApplicationReady() {
    return state.phase === 'ready';
}
