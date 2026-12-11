import DocumentManagementPage from '../pages/documents/DocumentManagementPage.jsx';
import PaymentOperationsPage from '../pages/finance/PaymentOperationsPage.jsx';
import { useLocation } from 'react-router-dom';

import { financePaths } from '../features/finance/finance.constants.js';
import FinanceManagementPage from '../pages/finance/FinanceManagementPage.jsx';

export default function FinanceModulePage() {
    const { pathname } = useLocation();
    const path = pathname.replace(/\/+$/, '') || '/';
    const type = financePaths[path];

    if (path === '/documents') {
        return <DocumentManagementPage />;
    }

    if (path === '/payments') {
        return <PaymentOperationsPage key="payment-operations" />;
    }

    if (path === '/refunds') {
        return (
            <PaymentOperationsPage
                key="refund-operations"
                initialTab="refunds"
            />
        );
    }


    return type
        ? <FinanceManagementPage key={type} type={type} />
        : <p>Financial module unavailable.</p>;
}
