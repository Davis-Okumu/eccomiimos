import { Link, useLocation } from 'react-router-dom';

import { ArrowLeft } from 'lucide-react';

import { usePageTitle } from '../../hooks/usePageTitle.js';

export default function PreviewPage() {
    const { pathname } = useLocation();

    usePageTitle('Development Preview');

    return (
        <main className="section">
            <div className="container container--narrow">
                <span className="eyebrow">
                    Development preview
                </span>

                <h1 style={{ marginBlock: '1.5rem' }}>
                    Coming together.
                </h1>

                <p className="text-muted">
                    This page will be implemented in
                    the upcoming frontend batches.
                </p>

                <p style={{ marginBlock: '1rem' }}>
                    Current route: {pathname}
                </p>

                <Link
                    to="/"
                    className="button button--primary"
                >
                    <ArrowLeft
                        size={18}
                        aria-hidden="true"
                    />

                    Return home
                </Link>
            </div>
        </main>
    );
}
