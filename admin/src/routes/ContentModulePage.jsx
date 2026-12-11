import { useLocation } from 'react-router-dom';

import { contentPaths } from
    '../features/content/content.constants.js';

import ContentManagementPage from
    '../pages/content/ContentManagementPage.jsx';

export default function ContentModulePage() {
    const { pathname } = useLocation();

    const path = pathname.replace(/\/+$/, '') || '/';
    const type = contentPaths[path];

    return type
        ? <ContentManagementPage key={type} type={type} />
        : <p>Content module unavailable.</p>;
}