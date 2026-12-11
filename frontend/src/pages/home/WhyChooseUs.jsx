import {
    Award,
    UsersRound,
    ShieldCheck,
    Handshake,
} from 'lucide-react';

import SectionHeading from '../../components/common/SectionHeading.jsx';

import './WhyChooseUs.css';

const values = [
    {
        icon: Award,
        title: 'Quality Craftsmanship',
        description: 'An emphasis on detail, function and lasting value.',
    },
    {
        icon: UsersRound,
        title: 'Professional Approach',
        description: 'Considered planning and clear project coordination.',
    },
    {
        icon: ShieldCheck,
        title: 'Transparency',
        description: 'Clear information to support informed decisions.',
    },
    {
        icon: Handshake,
        title: 'Client Focus',
        description: 'Solutions shaped around your individual requirements.',
    },
];

export default function WhyChooseUs() {
    return (
        <section className="section why-home">
            <div className="container">
                <SectionHeading
                    centered
                    eyebrow="Our approach"
                    title="Built on the right principles."
                    description="The values that guide our approach to property and construction."
                />

                <div className="grid-4">
                    {values.map(value => {
                        const Icon = value.icon;

                        return (
                            <article className="why-home__item" key={value.title}>
                                <div className="why-home__icon">
                                    <Icon size={30} strokeWidth={1.4} />
                                </div>

                                <h3>{value.title}</h3>
                                <p>{value.description}</p>
                            </article>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}
