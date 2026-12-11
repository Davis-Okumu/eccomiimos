import PublicResourceBoundary from '../features/public-resources/PublicResourceBoundary.jsx';
import { lazy, Suspense } from 'react';
import LoadingState from '../components/feedback/LoadingState.jsx';
import SiteMetadata from '../components/common/SiteMetadata.jsx';






















import { Routes, Route } from 'react-router-dom';

import PublicLayout from '../layouts/PublicLayout.jsx';
import HomePage from '../pages/home/HomePage.jsx';

import ScrollToTop from './ScrollToTop.jsx';

const AboutPage = lazy(() => import('../pages/about/AboutPage.jsx'));
const BlogPage = lazy(() => import('../pages/blog/BlogPage.jsx'));
const ArticlePage = lazy(() => import('../pages/blog/ArticlePage.jsx'));
const ContactPage = lazy(() => import('../pages/contact/ContactPage.jsx'));
const FAQsPage = lazy(() => import('../pages/faqs/FAQsPage.jsx'));
const LegalPage = lazy(() => import('../pages/legal/LegalPage.jsx'));
const ConstructionPage = lazy(() => import('../pages/construction/ConstructionPage.jsx'));
const ServiceDetailsPage = lazy(() => import('../pages/construction/ServiceDetailsPage.jsx'));
const ProjectsPage = lazy(() => import('../pages/projects/ProjectsPage.jsx'));
const ProjectDetailsPage = lazy(() => import('../pages/projects/ProjectDetailsPage.jsx'));
const PropertiesPage = lazy(() => import('../pages/properties/PropertiesPage.jsx'));
const PropertyDetailsPage = lazy(() => import('../pages/properties/PropertyDetailsPage.jsx'));
const LoginPage = lazy(() => import('../pages/auth/LoginPage.jsx'));
const RegisterPage = lazy(() => import('../pages/auth/RegisterPage.jsx'));
const ForgotPasswordPage = lazy(() => import('../pages/auth/ForgotPasswordPage.jsx'));
const ResetPasswordPage = lazy(() => import('../pages/auth/ResetPasswordPage.jsx'));
const AccountRoutes = lazy(() => import('./AccountRoutes.jsx'));
const NotFoundPage = lazy(() => import('../pages/errors/NotFoundPage.jsx'));

export default function AppRoutes() {
    return (
        <>
            <ScrollToTop />

            <SiteMetadata />

            <Suspense fallback={<LoadingState fullPage />}>
                <Routes>
                <Route element={<PublicLayout />}>
                    <Route index element={<HomePage />} />

                    <Route path="properties" element={<PublicResourceBoundary resource="properties"><PropertiesPage /></PublicResourceBoundary>} />
                    <Route path="properties/:slug" element={<PublicResourceBoundary resource="properties"><PropertyDetailsPage /></PublicResourceBoundary>} />

                    <Route path="construction" element={<PublicResourceBoundary resource="construction"><ConstructionPage /></PublicResourceBoundary>} />
                    <Route path="construction/:slug" element={<PublicResourceBoundary resource="construction"><ServiceDetailsPage /></PublicResourceBoundary>} />

                    <Route path="projects" element={<PublicResourceBoundary resource="projects"><ProjectsPage /></PublicResourceBoundary>} />
                    <Route path="projects/:slug" element={<PublicResourceBoundary resource="projects"><ProjectDetailsPage /></PublicResourceBoundary>} />

                    <Route path="about" element={<AboutPage />} />

                    <Route path="blog" element={<PublicResourceBoundary resource="blog"><BlogPage /></PublicResourceBoundary>} />
                    <Route path="blog/:slug" element={<PublicResourceBoundary resource="blog"><ArticlePage /></PublicResourceBoundary>} />

                    <Route path="contact" element={<ContactPage />} />
                    <Route path="faqs" element={<PublicResourceBoundary resource="faqs"><FAQsPage /></PublicResourceBoundary>} />

                    <Route path="privacy-policy" element={<LegalPage document="privacy" />} />
                    <Route path="terms-and-conditions" element={<LegalPage document="terms" />} />
                    <Route path="cookie-policy" element={<LegalPage document="cookies" />} />

                    <Route path="login" element={<LoginPage />} />
                    <Route path="register" element={<RegisterPage />} />
                    <Route path="forgot-password" element={<ForgotPasswordPage />} />
                    <Route path="reset-password" element={<ResetPasswordPage />} />
                    <Route path="account/*" element={<AccountRoutes />} />

                    <Route path="*" element={<NotFoundPage />} />
                </Route>
            </Routes>
            </Suspense>
        </>
    );
}
