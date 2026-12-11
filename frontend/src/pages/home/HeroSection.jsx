import { ArrowDown, ArrowUpRight } from 'lucide-react';

import Button from '../../components/common/Button.jsx';
import { homeImages } from '../../data/home.data.js';

import './HeroSection.css';

export default function HeroSection() {
    return (
        <section className="home-hero">
            <img
                className="home-hero__image"
                src={homeImages.hero}
                alt=""
                fetchPriority="high"
                onError={event => {
                    event.currentTarget.hidden = true;
                }}
            />

            <div className="home-hero__overlay" />

            <div className="container home-hero__container">
                <div className="home-hero__content">
                    <span className="eyebrow">
                        Property. Purpose. Possibility.
                    </span>

                    <h1>
                        Exceptional Properties.
                        <em>Enduring Foundations.</em>
                    </h1>

                    <p>
                        Discover exceptional spaces and construction
                        solutions built around your vision, your
                        ambitions and your future.
                    </p>

                    <div className="home-hero__actions">
                        <Button
                            to="/properties"
                            variant="accent"
                            size="large"
                            icon={ArrowUpRight}
                        >
                            Explore Properties
                        </Button>

                        <Button
                            to="/construction"
                            variant="light"
                            size="large"
                        >
                            Our Services
                        </Button>
                    </div>
                </div>

                <div className="home-hero__bottom">
                    <a href="#property-search">
                        <span className="home-hero__scroll-icon">
                            <ArrowDown size={18} />
                        </span>
                        Discover more
                    </a>

                    <span className="home-hero__caption">
                        Architectural imagery
                    </span>
                </div>
            </div>
        </section>
    );
}
