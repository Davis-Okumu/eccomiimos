import { Outlet, useLocation } from 'react-router-dom';

import Header from '../components/layout/Header.jsx';
import Footer from '../components/layout/Footer.jsx';

import './PublicLayout.css';

export default function PublicLayout() {
    const { pathname } = useLocation();

    return (
        <div className={`public-layout ${
            pathname === '/' ? 'public-layout--home' : ''
        }`}>
            <a className="skip-link" href="#main-content">
                Skip to content
            </a>

            <Header />

            <main id="main-content" className="public-layout__main">
                <Outlet />
            </main>

            <Footer />
        </div>
    );
}
