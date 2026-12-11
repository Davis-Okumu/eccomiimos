import { useContext } from 'react';

import {
    PropertyPreviewContext,
} from '../features/properties/PropertyPreviewContext.js';

export function usePropertyPreview() {
    const context = useContext(PropertyPreviewContext);

    if (!context) {
        throw new Error(
            'Property preview provider is unavailable.',
        );
    }

    return context;
}
