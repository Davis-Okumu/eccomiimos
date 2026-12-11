import { Component } from 'react';
import { AlertTriangle } from 'lucide-react';

import EmptyState from './EmptyState.jsx';

export default class AppErrorBoundary extends Component {
    state = {
        failed: false,
    };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    render() {
        if (!this.state.failed) {
            return this.props.children;
        }

        return (
            <main
                className="admin-card"
                style={{
                    maxWidth: 650,
                    margin: '10vh auto',
                }}
            >
                <EmptyState
                    icon={AlertTriangle}
                    title="The workspace encountered an error"
                    description="Reload the application to try again."
                >
                    <button
                        type="button"
                        className="admin-button admin-button--primary"
                        onClick={() => window.location.reload()}
                    >
                        Reload workspace
                    </button>
                </EmptyState>
            </main>
        );
    }
}
