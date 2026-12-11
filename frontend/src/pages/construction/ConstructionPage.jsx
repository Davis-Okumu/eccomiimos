import { useLocation } from 'react-router-dom';
import { Check, ArrowDown } from 'lucide-react';

import PageHero from '../../components/common/PageHero.jsx';
import ServiceCard from '../../components/service/ServiceCard.jsx';
import ConstructionProcess from '../../components/service/ConstructionProcess.jsx';
import ConstructionCTA from '../../components/service/ConstructionCTA.jsx';

import {
    constructionImages,
    constructionServices,
} from '../../data/construction.data.js';

import { usePageTitle } from '../../hooks/usePageTitle.js';

import './ConstructionPage.css';

export default function ConstructionPage() {
    usePageTitle('Construction Services');

    const location = useLocation();

    const basePath = location.pathname.startsWith('/services')
        ? '/services'
        : '/construction';

    return (
        <div className="construction-page">
            <PageHero
                eyebrow="Construction & development"
                title="Built around your vision."
                description="Explore a considered approach to construction, development and the transformation of spaces."
                image={constructionImages.hero}
                breadcrumbs={[
                    { label: 'Construction services' },
                ]}
            />

            <section className="section construction-intro">
                <div className="container construction-intro__grid">
                    <div className="construction-intro__image">
                        <img
                            src={constructionImages.architecture}
                            alt="Illustrative contemporary architectural design"
                            loading="lazy"
                            onError={event => {
                                event.currentTarget.hidden = true;
                            }}
                        />

                        <div className="construction-intro__caption">
                            <span>Considered design.</span>
                            <strong>Purposeful construction.</strong>
                        </div>
                    </div>

                    <div className="construction-intro__content">
                        <span className="eyebrow">
                            From concept to completion
                        </span>

                        <h2>
                            Creating spaces with lasting purpose.
                        </h2>

                        <p>
                            Every project begins with an idea.
                            A thoughtful construction process
                            transforms that idea into a space
                            designed for its intended purpose.
                        </p>

                        <p>
                            Explore our proposed approach to
                            residential construction, commercial
                            development and property improvement.
                        </p>

                        <div className="construction-intro__values">
                            {[
                                'Considered project planning',
                                'Clear scope and communication',
                                'Attention to materials and finishes',
                                'Coordinated project delivery',
                            ].map(value => (
                                <span key={value}>
                                    <Check size={18} />
                                    {value}
                                </span>
                            ))}
                        </div>

                        <a href="#construction-services">
                            Explore construction services
                            <ArrowDown size={18} />
                        </a>
                    </div>
                </div>
            </section>

            <section
                className="section construction-collection"
                id="construction-services"
            >
                <div className="container">
                    <div className="construction-collection__heading">
                        <span className="eyebrow">
                            Our service collection
                        </span>
                        <h2>Expertise for every stage.</h2>
                        <p>
                            Explore construction and development
                            service categories.
                        </p>
                    </div>

                    {constructionServices.length > 0 ? (
                        <>
                            <p className="construction-demo-note">
                                Preview service descriptions and
                                illustrative photography. Service
                                availability requires company confirmation.
                            </p>

                            <div className="construction-services-grid">
                                {constructionServices.map(service => (
                                    <ServiceCard
                                        key={service.id}
                                        service={service}
                                        basePath={basePath}
                                    />
                                ))}
                            </div>
                        </>
                    ) : (
                        <div className="construction-empty">
                            Published construction services
                            will appear here.
                        </div>
                    )}
                </div>
            </section>

            <ConstructionProcess />
            <ConstructionCTA />
        </div>
    );
}
