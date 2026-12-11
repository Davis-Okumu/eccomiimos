import { useContext } from 'react';

import { ContentPreviewContext } from
    '../features/content/ContentPreviewContext.js';

export function useContentPreview() {
    const context = useContext(ContentPreviewContext);

    if (!context) {
        throw new Error('Content preview provider is unavailable.');
    }

    return context;
}