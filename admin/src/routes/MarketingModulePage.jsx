import { useLocation } from 'react-router-dom';
import { marketingPaths } from '../features/marketing/marketing.constants.js';
import MarketingManagementPage from '../pages/marketing/MarketingManagementPage.jsx';

export default function MarketingModulePage() {
    const { pathname } = useLocation();
    const path = pathname.replace(/\/+$/, '') || '/';
    const module = marketingPaths[path];

    if (!module) {
        return <p>Marketing workspace not found.</p>;
    }

    return <MarketingManagementPage key={module} module={module} />;
}