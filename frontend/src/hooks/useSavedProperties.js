import { useSyncExternalStore } from 'react';

const KEY = 'eccomiimos.saved-properties.v1';
const EVENT = 'eccomiimos:saved-properties';

let snapshot = [];

function readStorage() {
    try {
        const parsed = JSON.parse(
            window.localStorage.getItem(KEY) || '[]',
        );

        return Array.isArray(parsed)
            ? parsed.filter(value => typeof value === 'string')
            : [];
    } catch {
        return [];
    }
}

snapshot = readStorage();

function subscribe(listener) {
    const update = () => {
        snapshot = readStorage();
        listener();
    };

    window.addEventListener('storage', update);
    window.addEventListener(EVENT, listener);

    return () => {
        window.removeEventListener('storage', update);
        window.removeEventListener(EVENT, listener);
    };
}

function getSnapshot() {
    return snapshot;
}

function toggleSavedProperty(id) {
    snapshot = snapshot.includes(id)
        ? snapshot.filter(value => value !== id)
        : [...snapshot, id];

    try {
        window.localStorage.setItem(
            KEY,
            JSON.stringify(snapshot),
        );
    } catch {
        // In-memory favourites remain available for this session.
    }

    window.dispatchEvent(new Event(EVENT));
}

export default function useSavedProperties() {
    const savedIds = useSyncExternalStore(
        subscribe,
        getSnapshot,
        getSnapshot,
    );

    return {
        savedIds,
        toggleSavedProperty,
        isSaved: id => savedIds.includes(id),
    };
}
