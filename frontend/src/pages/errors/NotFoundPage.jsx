import { Link } from 'react-router-dom';
import { ArrowRight, ArrowLeft } from 'lucide-react';

import { usePageTitle } from '../../hooks/usePageTitle.js';

import './NotFoundPage.css';

export default function NotFoundPage() {
    usePageTitle('Page not found');

    return (
        <section className="website-not-found">
            <div className="container website-not-found__inner">
                <div className="website-not-found__number">
                    404
                </div>

                <span className="eyebrow">
                    A different direction
                </span>

                <h1>This page could not be found.</h1>

                <p>
                    The page you are looking for may have moved
                    or is no longer available. There is still
                    plenty to discover.
                </p>

                <div className="website-not-found__actions">
                    <Link
                        to="/"
                        className="button button--primary"
                    >
                        <ArrowLeft size={18} />
                        Return home
                    </Link>

                    <Link
                        to="/properties"
                        className="button button--outline"
                    >
                        Explore properties
                        <ArrowRight size={18} />
                    </Link>
                </div>

                <Link
                    to="/contact"
                    className="website-not-found__contact"
                >
                    Need assistance? Contact our team.
                </Link>
            </div>
        </section>
    );
}
