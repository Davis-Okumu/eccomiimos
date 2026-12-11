import { lazy as marketingLazy, Suspense as MarketingSuspense } from 'react';

const MarketingModulePage = marketingLazy(
    () => import('./MarketingModulePage.jsx')
);

import { lazy } from 'react';










import { useLocation } from 'react-router-dom';







const AdministrationModulePage = lazy(() => import('./AdministrationModulePage.jsx'));
const ContentModulePage = lazy(() => import('./ContentModulePage.jsx'));
const FinanceModulePage = lazy(() => import('./FinanceModulePage.jsx'));
const CrmModulePage = lazy(() => import('./CrmModulePage.jsx'));
const ConstructionModulePage = lazy(() => import('./ConstructionModulePage.jsx'));
const PropertiesPage = lazy(() => import('../pages/properties/PropertiesPage.jsx'));
const TaxonomyPage = lazy(() => import('../pages/properties/TaxonomyPage.jsx'));
const MediaPage = lazy(() => import('../pages/media/MediaPage.jsx'));
const ModulePreviewPage = lazy(() => import('../pages/errors/ModulePreviewPage.jsx'));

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

        case '/marketing':
        case '/campaigns':
        case '/newsletters':
        case '/subscribers':
        case '/audience-segments':
        case '/email-templates':
        case '/notifications':
        case '/delivery-logs':
        case '/suppressions':
        case '/campaign-analytics':
            return (
                <MarketingSuspense fallback={<p>Loading marketing workspace...</p>}>
                    <MarketingModulePage />
                </MarketingSuspense>
            );


        default:
            return <ModulePreviewPage />;
    }
}
