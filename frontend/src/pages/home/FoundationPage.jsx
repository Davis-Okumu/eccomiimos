import {
    ArrowUpRight,
    Building2,
} from 'lucide-react';

import Button from '../../components/common/Button.jsx';

import { usePageTitle } from '../../hooks/usePageTitle.js';

import './FoundationPage.css';

export default function FoundationPage() {
    usePageTitle('Real Estate & Construction');

    return (
        <main className="foundation">
            <div className="foundation__decoration" />

            <div className="foundation__content">
                <div className="foundation__brand">
                    <Building2
                        size={42}
                        strokeWidth={1.2}
                        aria-hidden="true"
                    />

                    <span>ECCOMIIMOS</span>

                    <small>
                        REAL ESTATE & CONSTRUCTION
                    </small>
                </div>

                <div className="foundation__line" />

                <span className="foundation__eyebrow">
                    PROPERTY. PURPOSE. POSSIBILITY.
                </span>

                <h1>
                    Exceptional Properties.
                    <em>Enduring Foundations.</em>
                </h1>

                <p>
                    Real estate and construction
                    solutions built around your vision.
                </p>

                <Button
                    variant="accent"
                    icon={ArrowUpRight}
                    size="large"
                    to="/properties"
                >
                    Explore Our Vision
                </Button>

                <div className="foundation__status">
                    Frontend development preview
                </div>
            </div>

            <div className="foundation__footer">
                ECCOMIIMOS
                <span />
                Built around your vision
            </div>
        </main>
    );
}
