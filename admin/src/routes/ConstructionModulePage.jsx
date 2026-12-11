import { useLocation } from 'react-router-dom';

import ConstructionRecordsPage from '../pages/construction/ConstructionRecordsPage.jsx';
import ModulePreviewPage from '../pages/errors/ModulePreviewPage.jsx';
import { constructionPaths } from '../features/construction/construction.constants.js';

export default function ConstructionModulePage() {
    const { pathname } = useLocation();
    const path = pathname.replace(/\/+$/, '') || '/';
    const type = constructionPaths[path];

    return type
        ? <ConstructionRecordsPage key={type} type={type} />
        : <ModulePreviewPage />;
}