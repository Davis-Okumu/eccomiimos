import AdminNotificationInboxPage from '../pages/notifications/AdminNotificationInboxPage.jsx';
import MarketingPreviewProvider from '../features/marketing/MarketingPreviewProvider.jsx';
import AdminRouteBoundary from '../components/common/AdminRouteBoundary.jsx';
import IntegratedDashboardPage from '../pages/dashboard/IntegratedDashboardPage.jsx';

import AdministrationPreviewProvider from '../features/administration/AdministrationPreviewProvider.jsx';

import ContentPreviewProvider from '../features/content/ContentPreviewProvider.jsx';

import FinancePreviewProvider from '../features/finance/FinancePreviewProvider.jsx';

import CrmPreviewProvider from '../features/crm/CrmPreviewProvider.jsx';

import ConstructionPreviewProvider from '../features/construction/ConstructionPreviewProvider.jsx';

import PropertyModulePage from './PropertyModulePage.jsx';
import PropertyPreviewProvider from '../features/properties/PropertyPreviewProvider.jsx';
import {
    Route,
    Routes,
} from 'react-router-dom';

import AdminAccessGate from '../features/auth/AdminAccessGate.jsx';
import AdminLayout from '../layouts/AdminLayout.jsx';

import LoginPage from '../pages/auth/LoginPage.jsx';


import NotFoundPage from '../pages/errors/NotFoundPage.jsx';

import {
    navigationItems,
} from '../constants/navigation.constants.js';

export default function AppRoutes() {
    return (
        <Routes>
            <Route path="/login" element={<LoginPage />} />

            <Route element={<AdminAccessGate />}>
                <Route element={<CrmPreviewProvider><ConstructionPreviewProvider>
                        <ContentPreviewProvider><PropertyPreviewProvider>
                            <FinancePreviewProvider><AdministrationPreviewProvider><MarketingPreviewProvider><AdminLayout /></MarketingPreviewProvider></AdministrationPreviewProvider></FinancePreviewProvider>
                        </PropertyPreviewProvider></ContentPreviewProvider>
                    </ConstructionPreviewProvider></CrmPreviewProvider>}>
                    <Route
                        index
                        element={<AdminRouteBoundary><IntegratedDashboardPage /></AdminRouteBoundary>}
                    />

                    {navigationItems
                        .filter(item => item.path !== '/')
                        .map(item => (
                            <Route
                                key={item.path}
                                path={item.path.slice(1)}
                                element={<AdminRouteBoundary>{
                                    item.path === '/notification-inbox'
                                        ? <AdminNotificationInboxPage />
                                        : <PropertyModulePage />
                                }</AdminRouteBoundary>}
                            />
                        ))
                    }

                    <Route
                        path="*"
                        element={<NotFoundPage />}
                    />
                </Route>
            </Route>
        </Routes>
    );
}
