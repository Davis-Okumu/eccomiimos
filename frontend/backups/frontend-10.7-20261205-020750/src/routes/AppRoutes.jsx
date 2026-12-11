import LoginPage from '../pages/auth/LoginPage.jsx';
import RegisterPage from '../pages/auth/RegisterPage.jsx';
import ForgotPasswordPage from '../pages/auth/ForgotPasswordPage.jsx';
import ResetPasswordPage from '../pages/auth/ResetPasswordPage.jsx';
import AccountRoutes from './AccountRoutes.jsx';

import AboutPage from '../pages/about/AboutPage.jsx';
import BlogPage from '../pages/blog/BlogPage.jsx';
import ArticlePage from '../pages/blog/ArticlePage.jsx';
import ContactPage from '../pages/contact/ContactPage.jsx';
import FAQsPage from '../pages/faqs/FAQsPage.jsx';
import LegalPage from '../pages/legal/LegalPage.jsx';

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

                    <Route path="about" element={<AboutPage />} />

                    <Route path="blog" element={<BlogPage />} />
                    <Route path="blog/:slug" element={<ArticlePage />} />

                    <Route path="contact" element={<ContactPage />} />
                    <Route path="faqs" element={<FAQsPage />} />

                    <Route path="privacy-policy" element={<LegalPage document="privacy" />} />
                    <Route path="terms-and-conditions" element={<LegalPage document="terms" />} />
                    <Route path="cookie-policy" element={<LegalPage document="cookies" />} />

                    <Route path="login" element={<LoginPage />} />
                    <Route path="register" element={<RegisterPage />} />
                    <Route path="forgot-password" element={<ForgotPasswordPage />} />
                    <Route path="reset-password" element={<ResetPasswordPage />} />
                    <Route path="account/*" element={<AccountRoutes />} />

                    <Route path="*" element={<PreviewPage />} />
                </Route>
            </Routes>
        </>
    );
}
