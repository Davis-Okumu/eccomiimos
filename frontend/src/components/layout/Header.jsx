import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ArrowUpRight, Menu, X, UserRound } from 'lucide-react';

import Brand from '../common/Brand.jsx';
import { MAIN_NAVIGATION } from '../../constants/site.constants.js';

import './Header.css';

export default function Header() {
    const { pathname } = useLocation();

    const [scrolled, setScrolled] = useState(
        () => window.scrollY > 30,
    );

    const [menuPath, setMenuPath] = useState(null);

    const menuOpen = menuPath === pathname;
    const transparent = pathname === '/' && !scrolled && !menuOpen;

    useEffect(() => {
        const update = () => setScrolled(window.scrollY > 30);

        window.addEventListener('scroll', update, { passive: true });

        return () => window.removeEventListener('scroll', update);
    }, []);

    useEffect(() => {
        if (!menuOpen) return undefined;

        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const close = event => {
            if (event.key === 'Escape') setMenuPath(null);
        };

        window.addEventListener('keydown', close);

        return () => {
            document.body.style.overflow = previous;
            window.removeEventListener('keydown', close);
        };
    }, [menuOpen]);

    return (
        <header className={`site-header ${
            transparent ? 'site-header--transparent' : ''
        }`}>
            <div className="site-header__inner container">
                <Brand light={transparent} />

                <nav className="desktop-navigation" aria-label="Main navigation">
                    {MAIN_NAVIGATION.map(item => (
                        <NavLink
                            key={item.path}
                            to={item.path}
                            end={item.path === '/'}
                        >
                            {item.label}
                        </NavLink>
                    ))}
                </nav>

                <div className="site-header__actions">
                    <Link
                        to="/login"
                        className="header-account"
                        aria-label="Customer account"
                    >
                        <UserRound size={20} />
                    </Link>

                    <Link to="/contact" className="header-consultation">
                        Let's Talk
                        <ArrowUpRight size={16} />
                    </Link>

                    <button
                        type="button"
                        className="mobile-toggle"
                        aria-label={menuOpen ? 'Close menu' : 'Open menu'}
                        aria-expanded={menuOpen}
                        aria-controls="mobile-navigation"
                        onClick={() => setMenuPath(
                            menuOpen ? null : pathname,
                        )}
                    >
                        {menuOpen ? <X /> : <Menu />}
                    </button>
                </div>
            </div>

            {menuOpen && (
                <nav
                    id="mobile-navigation"
                    className="mobile-navigation"
                    aria-label="Mobile navigation"
                >
                    {MAIN_NAVIGATION.map((item, index) => (
                        <NavLink
                            key={item.path}
                            to={item.path}
                            end={item.path === '/'}
                            onClick={() => setMenuPath(null)}
                        >
                            <small>0{index + 1}</small>
                            {item.label}
                            <ArrowUpRight size={20} />
                        </NavLink>
                    ))}

                    <Link
                        to="/login"
                        className="button button--primary"
                        onClick={() => setMenuPath(null)}
                    >
                        Customer Account
                    </Link>
                </nav>
            )}
        </header>
    );
}
