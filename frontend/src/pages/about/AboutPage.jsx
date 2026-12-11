import { Link } from 'react-router-dom';

import {
    ArrowUpRight,
    ShieldCheck,
    Gem,
    Compass,
    Users,
    Building2,
    HardHat,
} from 'lucide-react';

import PageHero from '../../components/common/PageHero.jsx';
import ConstructionCTA from '../../components/service/ConstructionCTA.jsx';

import {
    companyImages,
    companyValues,
    companyApproach,
} from '../../data/company.data.js';

import { usePageTitle } from '../../hooks/usePageTitle.js';

import '../../styles/information.css';
import './AboutPage.css';

const icons = {
    quality: Gem,
    integrity: ShieldCheck,
    purpose: Compass,
    people: Users,
};

export default function AboutPage() {
    usePageTitle('About Us');

    return (
        <div className="about-company">
            <PageHero
                eyebrow="The ECCOMIIMOS vision"
                title="Building possibilities. Creating value."
                description="Real estate and construction brought together through a considered, people-focused approach."
                image={companyImages.about}
                breadcrumbs={[{ label: 'About us' }]}
            />

            <section className="info-section info-section--white">
                <div className="container about-story">
                    <div className="about-story__visual">
                        <div className="info-image about-story__main">
                            <img
                                src={companyImages.building}
                                alt="Illustrative contemporary residence"
                                loading="lazy"
                                onError={e => {
                                    e.currentTarget.hidden = true;
                                }}
                            />
                        </div>

                        <div className="info-image about-story__secondary">
                            <img
                                src={companyImages.interior}
                                alt="Illustrative contemporary interior"
                                loading="lazy"
                                onError={e => {
                                    e.currentTarget.hidden = true;
                                }}
                            />
                        </div>

                        <span className="about-story__label">
                            Spaces with purpose.
                        </span>
                    </div>

                    <div className="about-story__content">
                        <span className="eyebrow">Who we are</span>

                        <h2>
                            A vision for better spaces.
                        </h2>

                        <p>
                            ECCOMIIMOS brings property discovery
                            and construction services together
                            within one platform.
                        </p>

                        <p>
                            Whether you are exploring a new home,
                            considering commercial property or
                            planning a construction project,
                            our intended approach begins with
                            understanding your requirements.
                        </p>

                        <p>
                            We believe that the value of a space
                            extends beyond its appearance.
                            It should respond to the needs of
                            the people who use it.
                        </p>

                        <Link
                            to="/properties"
                            className="info-action"
                        >
                            Explore properties
                            <ArrowUpRight size={18} />
                        </Link>
                    </div>
                </div>
            </section>

            <section className="about-purpose">
                <div className="container about-purpose__grid">
                    <article>
                        <span className="eyebrow">Our mission</span>

                        <h2>
                            Connecting people with possibilities.
                        </h2>

                        <p>
                            To support informed property decisions
                            and purposeful construction through
                            clear information, considered planning
                            and coordinated services.
                        </p>
                    </article>

                    <article>
                        <span className="eyebrow">Our vision</span>

                        <h2>
                            Creating spaces with enduring value.
                        </h2>

                        <p>
                            To develop a trusted approach to
                            real estate and construction that
                            prioritizes practical requirements,
                            responsible decisions and lasting quality.
                        </p>
                    </article>
                </div>
            </section>

            <section className="info-section info-section--cream">
                <div className="container">
                    <div className="info-heading">
                        <span className="eyebrow">
                            What guides us
                        </span>
                        <h2>Principles behind every decision.</h2>
                    </div>

                    <div className="about-values">
                        {companyValues.map(value => {
                            const Icon = icons[value.icon];

                            return (
                                <article key={value.title}>
                                    <Icon
                                        size={33}
                                        strokeWidth={1.4}
                                    />

                                    <h3>{value.title}</h3>
                                    <p>{value.description}</p>
                                </article>
                            );
                        })}
                    </div>
                </div>
            </section>

            <section className="info-section info-section--white">
                <div className="container">
                    <div className="info-heading">
                        <span className="eyebrow">
                            Our areas of focus
                        </span>
                        <h2>Two disciplines. One vision.</h2>
                    </div>

                    <div className="about-disciplines">
                        {[
                            {
                                title: 'Real Estate',
                                image: companyImages.building,
                                Icon: Building2,
                                path: '/properties',
                                description:
                                    'Explore residential, commercial and land property opportunities.',
                            },
                            {
                                title: 'Construction',
                                image: companyImages.construction,
                                Icon: HardHat,
                                path: '/construction',
                                description:
                                    'Explore construction, development and property improvement services.',
                            },
                        ].map(item => (
                            <article key={item.title}>
                                <div className="info-image">
                                    <img
                                        src={item.image}
                                        alt=""
                                        loading="lazy"
                                        onError={e => {
                                            e.currentTarget.hidden = true;
                                        }}
                                    />
                                </div>

                                <div>
                                    <item.Icon
                                        size={28}
                                        strokeWidth={1.4}
                                    />

                                    <h3>{item.title}</h3>
                                    <p>{item.description}</p>

                                    <Link to={item.path}>
                                        Discover more
                                        <ArrowUpRight size={18} />
                                    </Link>
                                </div>
                            </article>
                        ))}
                    </div>
                </div>
            </section>

            <section className="info-section info-section--cream">
                <div className="container">
                    <div className="info-heading">
                        <span className="eyebrow">Our approach</span>
                        <h2>From the first conversation.</h2>
                    </div>

                    <div className="about-approach">
                        {companyApproach.map(step => (
                            <article key={step.number}>
                                <span>{step.number}</span>
                                <h3>{step.title}</h3>
                                <p>{step.description}</p>
                            </article>
                        ))}
                    </div>

                    <p className="about-editorial-note">
                        Company statements and photography are
                        proposed website content pending business
                        approval.
                    </p>
                </div>
            </section>

            <ConstructionCTA />
        </div>
    );
}
