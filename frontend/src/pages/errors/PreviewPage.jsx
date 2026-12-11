import { useLocation } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';

import Button from '../../components/common/Button.jsx';
import { usePageTitle } from '../../hooks/usePageTitle.js';

import './PreviewPage.css';

export default function PreviewPage() {
    const { pathname } = useLocation();

    const title = pathname
        .split('/')
        .filter(Boolean)
        .map(part => part.replaceAll('-', ' '))
        .join(' / ');

    usePageTitle('Development Preview');

    return (
        <section className="section preview-page">
            <div className="container container--narrow">
                <span className="eyebrow">Development preview</span>

                <h1>{title || 'Explore ECCOMIIMOS'}</h1>

                <p>
                    This page is scheduled for implementation
                    in the upcoming frontend batches.
                </p>

                <div className="preview-page__actions">
                    <Button
                        to="/"
                        icon={ArrowLeft}
                        iconPosition="left"
                    >
                        Return Home
                    </Button>

                    <Button
                        to="/properties"
                        variant="outline"
                        icon={ArrowUpRight}
                    >
                        Properties
                    </Button>
                </div>
            </div>
        </section>
    );
}
