import { NavLink } from 'react-router-dom';
import { X, LogOut } from 'lucide-react';

import Brand from '../common/Brand.jsx';
import { useAuth } from '../../hooks/useAuth.js';

import {
    navigationGroups,
} from '../../constants/navigation.constants.js';

import './AdminSidebar.css';

export default function AdminSidebar({
    collapsed,
    mobileOpen,
    onClose,
}) {
    const { signOut } = useAuth();

    return (
        <aside
            id="admin-sidebar"
            className={[
                'admin-sidebar',
                collapsed ? 'admin-sidebar--collapsed' : '',
                mobileOpen ? 'admin-sidebar--mobile-open' : '',
            ].filter(Boolean).join(' ')}
        >
            <div className="admin-sidebar__brand">
                <NavLink to="/" onClick={onClose}>
                    <Brand compact={collapsed} light />
                </NavLink>

                <button
                    type="button"
                    className="admin-sidebar__close"
                    aria-label="Close navigation"
                    onClick={onClose}
                >
                    <X size={22} />
                </button>
            </div>

            <nav
                className="admin-sidebar__navigation"
                aria-label="Administration navigation"
            >
                {navigationGroups.map(group => (
                    <div
                        className="admin-sidebar__group"
                        key={group.title}
                    >
                        <div className="admin-sidebar__label">
                            {group.title}
                        </div>

                        {group.items.map(item => {
                            const Icon = item.icon;

                            return (
                                <NavLink
                                    key={item.path}
                                    to={item.path}
                                    end={item.path === '/'}
                                    onClick={onClose}
                                    title={item.label}
                                    aria-label={item.label}
                                    className={({ isActive }) =>
                                        `admin-sidebar__link ${
                                            isActive
                                                ? 'is-active'
                                                : ''
                                        }`
                                    }
                                >
                                    <Icon
                                        size={18}
                                        strokeWidth={1.7}
                                    />

                                    <span>{item.label}</span>
                                </NavLink>
                            );
                        })}
                    </div>
                ))}
            </nav>

            <div className="admin-sidebar__footer">
                <button
                    type="button"
                    className="admin-sidebar__link"
                    onClick={signOut}
                    aria-label="Exit preview"
                    title="Exit preview"
                >
                    <LogOut size={18} />
                    <span>Exit preview</span>
                </button>
            </div>
        </aside>
    );
}
