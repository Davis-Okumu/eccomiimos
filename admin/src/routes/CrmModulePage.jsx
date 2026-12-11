import { useLocation } from 'react-router-dom';

import { crmPaths } from '../features/crm/crm.constants.js';
import CrmManagementPage from '../pages/crm/CrmManagementPage.jsx';
import ModulePreviewPage from '../pages/errors/ModulePreviewPage.jsx';

export default function CrmModulePage() {
    const { pathname } = useLocation();
    const path = pathname.replace(/\/+$/, '') || '/';
    const type = crmPaths[path];

    return type
        ? <CrmManagementPage key={type} type={type} />
        : <ModulePreviewPage />;
}