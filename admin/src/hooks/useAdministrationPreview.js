import { useContext } from 'react';

import { AdministrationPreviewContext } from
    '../features/administration/AdministrationPreviewContext.js';

export function useAdministrationPreview() {
    const context = useContext(AdministrationPreviewContext);

    if (!context) {
        throw new Error('Administration preview provider is unavailable.');
    }

    return context;
}