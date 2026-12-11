import { useLocation } from 'react-router-dom';

import { administrationPaths } from
    '../features/administration/administration.constants.js';

import AdministrationManagementPage from
    '../pages/administration/AdministrationManagementPage.jsx';

export default function AdministrationModulePage() {
    const { pathname } = useLocation();

    const path = pathname.replace(/\/+$/, '') || '/';
    const type = administrationPaths[path];

    return type
        ? <AdministrationManagementPage key={type} type={type} />
        : <p>Administration module unavailable.</p>;
}