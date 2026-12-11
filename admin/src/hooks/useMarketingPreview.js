import { useContext } from 'react';
import { MarketingPreviewContext } from '../features/marketing/MarketingPreviewContext.js';

export function useMarketingPreview() {
    const context = useContext(MarketingPreviewContext);

    if (!context) {
        throw new Error('Marketing preview provider is missing.');
    }

    return context;
}