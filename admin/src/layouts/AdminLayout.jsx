import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Info } from 'lucide-react';

import AdminSidebar from '../components/layout/AdminSidebar.jsx';
import AdminHeader from '../components/layout/AdminHeader.jsx';

import './AdminLayout.css';

export default function AdminLayout() {
    const [collapsed, setCollapsed] = useState(false);
    const [mobileOpen, setMobileOpen] = useState(false);

    const { pathname } = useLocation();

    useEffect(() => {
        window.scrollTo(0, 0);
    }, [pathname]);

    useEffect(() => {
        function handleEscape(event) {
            if (event.key === 'Escape') {
                setMobileOpen(false);
            }
        }

        document.addEventListener('keydown', handleEscape);

        return () => {
            document.removeEventListener('keydown', handleEscape);
        };
    }, []);

    function toggleSidebar() {
        if (window.matchMedia('(max-width: 900px)').matches) {
            setMobileOpen(value => !value);
        } else {
            setCollapsed(value => !value);
        }
    }

    return (
        <div className="admin-layout">
            <a
                className="admin-skip-link"
                href="#admin-main"
            >
                Skip to main content
            </a>

            <AdminSidebar
                collapsed={collapsed}
                mobileOpen={mobileOpen}
                onClose={() => setMobileOpen(false)}
            />

            {mobileOpen && (
                <button
                    type="button"
                    className="admin-layout__overlay"
                    aria-label="Close navigation"
                    onClick={() => setMobileOpen(false)}
                />
            )}

            <div className="admin-layout__workspace">
                <AdminHeader
                    collapsed={collapsed}
                    onToggle={toggleSidebar}
                />

                <main
                    id="admin-main"
                    className="admin-layout__main"
                    tabIndex={-1}
                >
                    <div className="admin-layout__preview">
                        <Info size={17} />

                        <span>
                            Development preview. Live business
                            records and administrative actions
                            are not connected.
                        </span>
                    </div>

                    <Outlet />
                </main>

                <footer className="admin-layout__footer">
                    <span>ECCOMIIMOS Administration</span>
                    <span>Management workspace</span>
                </footer>
            </div>
        </div>
    );
}
