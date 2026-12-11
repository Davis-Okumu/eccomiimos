import { useLocation } from 'react-router-dom';

import { financePaths } from '../features/finance/finance.constants.js';
import FinanceManagementPage from '../pages/finance/FinanceManagementPage.jsx';

export default function FinanceModulePage() {
    const { pathname } = useLocation();
    const path = pathname.replace(/\/+$/, '') || '/';
    const type = financePaths[path];

    return type
        ? <FinanceManagementPage key={type} type={type} />
        : <p>Financial module unavailable.</p>;
}