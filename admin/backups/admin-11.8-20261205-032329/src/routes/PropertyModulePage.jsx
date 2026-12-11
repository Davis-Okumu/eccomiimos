import AdministrationModulePage from './AdministrationModulePage.jsx';

import ContentModulePage from './ContentModulePage.jsx';

import FinanceModulePage from './FinanceModulePage.jsx';

import CrmModulePage from './CrmModulePage.jsx';

import ConstructionModulePage from './ConstructionModulePage.jsx';

import { useLocation } from 'react-router-dom';

import PropertiesPage from '../pages/properties/PropertiesPage.jsx';
import TaxonomyPage from '../pages/properties/TaxonomyPage.jsx';
import MediaPage from '../pages/media/MediaPage.jsx';

import ModulePreviewPage from '../pages/errors/ModulePreviewPage.jsx';

export default function PropertyModulePage() {
    const { pathname } = useLocation();

    const path = pathname.replace(/\/+$/, '') || '/';

    switch (path) {
        case '/properties':
            return <PropertiesPage />;

        case '/property-categories':
            return (
                <TaxonomyPage
                    key="categories"
                    type="categories"
                />
            );

        case '/locations':
            return (
                <TaxonomyPage
                    key="locations"
                    type="locations"
                />
            );

        case '/amenities':
            return (
                <TaxonomyPage
                    key="amenities"
                    type="amenities"
                />
            );

        case '/media':
            return <MediaPage />;

        case '/construction-services':
        case '/service-categories':
        case '/projects':
        case '/project-milestones':
        case '/construction-requests':
            return <ConstructionModulePage />;

        case '/customers':
        case '/leads':
        case '/enquiries':
        case '/appointments':
        case '/quotations':
            return <CrmModulePage />;

        case '/sales':
        case '/invoices':
        case '/payments':
        case '/refunds':
        case '/documents':
            return <FinanceModulePage />;

        case '/blog':
        case '/blog-categories':
        case '/pages':
        case '/homepage':
        case '/testimonials':
        case '/faqs':
            return <ContentModulePage />;

        case '/administrators':
        case '/roles':
        case '/permissions':
        case '/security':
        case '/audit-logs':
        case '/settings':
        case '/integrations':
        case '/system':
            return <AdministrationModulePage />;

        default:
            return <ModulePreviewPage />;
    }
}
