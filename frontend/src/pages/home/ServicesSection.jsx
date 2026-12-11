import { Link } from 'react-router-dom';

import {
    House,
    Building2,
    Hammer,
    ClipboardList,
    DraftingCompass,
    HardHat,
    ArrowUpRight,
} from 'lucide-react';

import SectionHeading from '../../components/common/SectionHeading.jsx';
import Button from '../../components/common/Button.jsx';

import {
    constructionServices,
    homeImages,
} from '../../data/home.data.js';

import './ServicesSection.css';

const icons = {
    house: House,
    building: Building2,
    hammer: Hammer,
    clipboard: ClipboardList,
    design: DraftingCompass,
    development: HardHat,
};

export default function ServicesSection() {
    return (
        <section className="section section--dark services-home">
            <div className="container">
                <div className="home-section-top">
                    <SectionHeading
                        eyebrow="Built with purpose"
                        title="From vision to reality."
                        description="Explore construction and development solutions for residential and commercial spaces."
                    />

                    <Button
                        to="/construction"
                        variant="light"
                        icon={ArrowUpRight}
                    >
                        All Services
                    </Button>
                </div>

                <div className="services-home__feature">
                    <img
                        src={homeImages.construction}
                        alt="Illustrative construction site"
                        loading="lazy"
                        onError={event => {
                            event.currentTarget.hidden = true;
                        }}
                    />

                    <div>
                        <span className="eyebrow">Build with intention</span>
                        <h3>Every great space begins with a vision.</h3>

                        <Button
                            to="/contact?subject=construction"
                            variant="accent"
                            icon={ArrowUpRight}
                        >
                            Discuss Your Project
                        </Button>
                    </div>
                </div>

                <div className="services-home__grid">
                    {constructionServices.map((service, index) => {
                        const Icon = icons[service.icon];

                        return (
                            <Link
                                key={service.slug}
                                to={`/construction/${service.slug}`}
                                className="service-home-card"
                            >
                                <div className="service-home-card__top">
                                    <Icon size={32} strokeWidth={1.3} />
                                    <span>0{index + 1}</span>
                                </div>

                                <h3>{service.title}</h3>
                                <p>{service.description}</p>

                                <span className="service-home-card__link">
                                    Explore service
                                    <ArrowUpRight size={17} />
                                </span>
                            </Link>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}
