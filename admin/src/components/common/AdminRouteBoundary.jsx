import { Component, Suspense } from 'react';

import {
    AlertTriangle,
    RefreshCw,
    LayoutDashboard,
} from 'lucide-react';

import { Link, useLocation } from 'react-router-dom';

import AdminRouteLoading from './AdminRouteLoading.jsx';

import './AdminRouteBoundary.css';

class WorkspaceErrorBoundary extends Component {
    constructor(props) {
        super(props);

        this.state = {
            failed: false,
        };
    }

    static getDerivedStateFromError() {
        return {
            failed: true,
        };
    }

    componentDidCatch() {
        // Do not expose exception details or business data in the UI.
        // Authoritative error reporting will be integrated later.
    }

    render() {
        if (!this.state.failed) {
            return this.props.children;
        }

        return (
            <section className="admin-route-error" role="alert">
                <div className="admin-route-error-icon">
                    <AlertTriangle size={32} />
                </div>

                <span>ECCOMIIMOS administration</span>

                <h2>Workspace temporarily unavailable</h2>

                <p>
                    This workspace could not be displayed.
                    Other administration modules may still be available.
                </p>

                <div className="admin-route-error-actions">
                    <button
                        type="button"
                        onClick={() => window.location.reload()}
                    >
                        <RefreshCw size={17} />
                        Reload application
                    </button>

                    <Link to="/">
                        <LayoutDashboard size={17} />
                        Return to dashboard
                    </Link>
                </div>

                <small>
                    Reloading the application clears temporary
                    development preview changes.
                </small>
            </section>
        );
    }
}

export default function AdminRouteBoundary({ children }) {
    const location = useLocation();

    return (
        <WorkspaceErrorBoundary key={location.pathname}>
            <Suspense fallback={<AdminRouteLoading />}>
                {children}
            </Suspense>
        </WorkspaceErrorBoundary>
    );
}