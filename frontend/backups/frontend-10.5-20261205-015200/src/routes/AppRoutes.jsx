import ConstructionPage from '../pages/construction/ConstructionPage.jsx';
import ServiceDetailsPage from '../pages/construction/ServiceDetailsPage.jsx';
import ProjectsPage from '../pages/projects/ProjectsPage.jsx';
import ProjectDetailsPage from '../pages/projects/ProjectDetailsPage.jsx';

import PropertiesPage from '../pages/properties/PropertiesPage.jsx';
import PropertyDetailsPage from '../pages/properties/PropertyDetailsPage.jsx';

import { Routes, Route } from 'react-router-dom';

import PublicLayout from '../layouts/PublicLayout.jsx';
import HomePage from '../pages/home/HomePage.jsx';
import PreviewPage from '../pages/errors/PreviewPage.jsx';
import ScrollToTop from './ScrollToTop.jsx';

export default function AppRoutes() {
    return (
        <>
            <ScrollToTop />

            <Routes>
                <Route element={<PublicLayout />}>
                    <Route index element={<HomePage />} />

                    <Route path="properties" element={<PropertiesPage />} />
                    <Route path="properties/:slug" element={<PropertyDetailsPage />} />

                    <Route path="construction" element={<ConstructionPage />} />
                    <Route path="construction/:slug" element={<ServiceDetailsPage />} />

                    <Route path="projects" element={<ProjectsPage />} />
                    <Route path="projects/:slug" element={<ProjectDetailsPage />} />

                    <Route path="about" element={<PreviewPage />} />

                    <Route path="blog" element={<PreviewPage />} />
                    <Route path="blog/:slug" element={<PreviewPage />} />

                    <Route path="contact" element={<PreviewPage />} />
                    <Route path="faqs" element={<PreviewPage />} />

                    <Route path="privacy-policy" element={<PreviewPage />} />
                    <Route path="terms-and-conditions" element={<PreviewPage />} />
                    <Route path="cookie-policy" element={<PreviewPage />} />

                    <Route path="login" element={<PreviewPage />} />
                    <Route path="register" element={<PreviewPage />} />
                    <Route path="forgot-password" element={<PreviewPage />} />
                    <Route path="reset-password" element={<PreviewPage />} />
                    <Route path="account/*" element={<PreviewPage />} />

                    <Route path="*" element={<PreviewPage />} />
                </Route>
            </Routes>
        </>
    );
}
