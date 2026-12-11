import { ArrowUpRight, Check } from 'lucide-react';

import Button from '../../components/common/Button.jsx';
import { homeImages } from '../../data/home.data.js';

import './AboutSection.css';

const principles = [
    'Thoughtful property solutions',
    'Attention to construction quality',
    'Clear communication throughout',
    'A client-focused approach',
];

export default function AboutSection() {
    return (
        <section className="section about-home">
            <div className="container about-home__grid">
                <div className="about-home__visual">
                    <img
                        src={homeImages.about}
                        alt="Illustrative contemporary architectural interior"
                        loading="lazy"
                        onError={event => {
                            event.currentTarget.hidden = true;
                        }}
                    />

                    <div className="about-home__image-caption">
                        <span>PROPERTY & CONSTRUCTION</span>
                        <strong>Built around your vision.</strong>
                    </div>
                </div>

                <div className="about-home__content">
                    <span className="eyebrow">Discover ECCOMIIMOS</span>

                    <h2>
                        More than property.
                        <em>More than construction.</em>
                    </h2>

                    <p>
                        ECCOMIIMOS brings real estate and construction
                        together, helping clients explore property
                        opportunities and turn project ideas into
                        considered, practical spaces.
                    </p>

                    <p>
                        From finding the right property to planning
                        your next development, our approach places
                        your requirements at the centre of the process.
                    </p>

                    <div className="about-home__principles">
                        {principles.map(principle => (
                            <span key={principle}>
                                <Check size={17} />
                                {principle}
                            </span>
                        ))}
                    </div>

                    <Button to="/about" icon={ArrowUpRight}>
                        Discover Our Story
                    </Button>
                </div>
            </div>
        </section>
    );
}
