import { Outlet, Link } from 'react-router-dom';
import { Info, ChevronRight } from 'lucide-react';

import AccountSidebar from '../components/account/AccountSidebar.jsx';

import './AccountLayout.css';

export default function AccountLayout() {
    return (
        <section className="customer-account">
            <div className="container">
                <div className="account-breadcrumb">
                    <Link to="/">Home</Link>
                    <ChevronRight size={14} />
                    <Link to="/account">My account</Link>
                </div>

                <header className="account-heading">
                    <span className="eyebrow">
                        Your personal space
                    </span>

                    <h1>My account</h1>

                    <p>
                        Your property interests and construction
                        journey, together in one place.
                    </p>
                </header>

                <div className="account-preview-banner">
                    <Info size={19} />

                    <span>
                        Development preview. You are not signed in.
                        Private records and account transactions
                        are unavailable.
                    </span>
                </div>

                <div className="account-layout-grid">
                    <AccountSidebar />

                    <div className="account-main">
                        <Outlet />
                    </div>
                </div>
            </div>
        </section>
    );
}
