import { useContext } from 'react';

import { FinancePreviewContext } from
    '../features/finance/FinancePreviewContext.js';

export function useFinancePreview() {
    const context = useContext(FinancePreviewContext);

    if (!context) {
        throw new Error('Financial preview provider is unavailable.');
    }

    return context;
}