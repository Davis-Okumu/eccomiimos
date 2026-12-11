import { Link, NavLink } from 'react-router-dom';
import { ArrowUpRight, UserRound } from 'lucide-react';

import { accountNavigation } from '../../features/account/account.constants.js';

import './AccountSidebar.css';

export default function AccountSidebar() {
    return (
        <aside className="account-sidebar">
            <div className="account-sidebar__identity">
                <div className="account-sidebar__avatar">
                    <UserRound size={24} />
                </div>

                <div>
                    <strong>Customer account</strong>
                    <span>Development preview</span>
                </div>
            </div>

            <nav aria-label="Customer account navigation">
                <span className="account-sidebar__label">
                    YOUR WORKSPACE
                </span>

                {accountNavigation.map(item => {
                    const Icon = item.icon;

                    return (
                        <NavLink
                            key={item.path}
                            to={item.path}
                            end={item.path === '/account'}
                        >
                            <Icon size={19} />
                            <span>{item.label}</span>
                        </NavLink>
                    );
                })}
            </nav>

            <Link
                className="account-sidebar__website"
                to="/properties"
            >
                Explore properties
                <ArrowUpRight size={17} />
            </Link>
        </aside>
    );
}
