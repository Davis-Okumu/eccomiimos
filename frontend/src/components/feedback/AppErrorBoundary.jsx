import { Component } from 'react';
import { AlertTriangle } from 'lucide-react';

import './AppErrorBoundary.css';

export default class AppErrorBoundary extends Component {
    constructor(props) {
        super(props);

        this.state = {
            hasError: false,
        };
    }

    static getDerivedStateFromError() {
        return { hasError: true };
    }

    componentDidCatch(error) {
        if (import.meta.env.DEV) {
            console.error(
                'ECCOMIIMOS rendering error:',
                error?.name || 'UnknownError',
            );
        }
    }

    render() {
        if (!this.state.hasError) {
            return this.props.children;
        }

        return (
            <main className="application-error">
                <div className="application-error__content">
                    <AlertTriangle size={44} strokeWidth={1.4} />

                    <span>ECCOMIIMOS</span>

                    <h1>Something unexpected happened.</h1>

                    <p>
                        The website could not display this page.
                        Please reload or return to the homepage.
                    </p>

                    <div className="application-error__actions">
                        <button
                            type="button"
                            className="button button--primary"
                            onClick={() => window.location.reload()}
                        >
                            Reload website
                        </button>

                        <a
                            href="/"
                            className="button button--outline"
                        >
                            Return home
                        </a>
                    </div>
                </div>
            </main>
        );
    }
}
