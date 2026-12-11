import { useContext } from 'react';
import { CrmPreviewContext } from '../features/crm/CrmPreviewContext.js';

export function useCrmPreview() {
    const context = useContext(CrmPreviewContext);

    if (!context) {
        throw new Error('CRM preview provider is unavailable.');
    }

    return context;
}