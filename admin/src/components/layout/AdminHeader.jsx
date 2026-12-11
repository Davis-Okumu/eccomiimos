import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';

import {
    Menu,
    PanelLeftClose,
    Search,
    CircleUserRound,
    ChevronRight,
    X,
} from 'lucide-react';

import {
    navigationItems,
    findNavigationItem,
} from '../../constants/navigation.constants.js';

import './AdminHeader.css';

export default function AdminHeader({
    collapsed,
    onToggle,
}) {
    const { pathname } = useLocation();

    const [search, setSearch] = useState('');
    const searchRef = useRef(null);

    const current = findNavigationItem(pathname);

    const results = search.trim()
        ? navigationItems.filter(item =>
            item.label.toLowerCase().includes(
                search.trim().toLowerCase(),
            ),
        ).slice(0, 8)
        : [];

    useEffect(() => {
        function outside(event) {
            if (!searchRef.current?.contains(event.target)) {
                setSearch('');
            }
        }

        document.addEventListener('pointerdown', outside);

        return () => {
            document.removeEventListener('pointerdown', outside);
        };
    }, []);

    return (
        <header className="admin-header">
            <button
                type="button"
                className="admin-header__toggle"
                aria-label="Toggle administration navigation"
                aria-controls="admin-sidebar"
                onClick={onToggle}
            >
                {collapsed
                    ? <Menu size={22} />
                    : <PanelLeftClose size={22} />
                }
            </button>

            <div className="admin-header__breadcrumb">
                <span>Workspace</span>
                <ChevronRight size={14} />
                <strong>{current?.label || 'Administration'}</strong>
            </div>

            <div
                className="admin-header__search"
                ref={searchRef}
            >
                <Search size={17} />

                <input
                    type="search"
                    value={search}
                    placeholder="Find a module..."
                    aria-label="Find an administration module"
                    onChange={event => setSearch(event.target.value)}
                    onKeyDown={event => {
                        if (event.key === 'Escape') {
                            setSearch('');
                        }
                    }}
                />

                {search && (
                    <button
                        type="button"
                        aria-label="Clear search"
                        onClick={() => setSearch('')}
                    >
                        <X size={15} />
                    </button>
                )}

                {search.trim() && (
                    <div className="admin-header__results">
                        {results.length ? results.map(item => (
                            <Link
                                key={item.path}
                                to={item.path}
                                onClick={() => setSearch('')}
                            >
                                <item.icon size={17} />
                                {item.label}
                            </Link>
                        )) : (
                            <p>No matching modules.</p>
                        )}
                    </div>
                )}
            </div>

            <div className="admin-header__profile">
                <CircleUserRound size={29} strokeWidth={1.4} />

                <div>
                    <strong>Preview workspace</strong>
                    <small>Not authenticated</small>
                </div>
            </div>
        </header>
    );
}
