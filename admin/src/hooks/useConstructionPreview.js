import { useContext } from 'react';
import { ConstructionPreviewContext } from '../features/construction/ConstructionPreviewContext.js';

export function useConstructionPreview() {
    const context = useContext(ConstructionPreviewContext);

    if (!context) {
        throw new Error('Construction preview provider is unavailable.');
    }

    return context;
}