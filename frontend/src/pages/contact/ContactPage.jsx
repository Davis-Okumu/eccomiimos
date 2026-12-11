import { Link, useSearchParams } from 'react-router-dom';

import {
    Mail,
    Phone,
    MapPin,
    Clock3,
    ArrowUpRight,
    Building2,
    HardHat,
    MessageCircle,
} from 'lucide-react';

import PageHero from '../../components/common/PageHero.jsx';
import ContactForm from '../../components/forms/ContactForm.jsx';

import {
    companyInformation,
    companyImages,
} from '../../data/company.data.js';

import { usePageTitle } from '../../hooks/usePageTitle.js';

import '../../styles/information.css';
import './ContactPage.css';

export default function ContactPage() {
    usePageTitle('Contact Us');

    const [params] = useSearchParams();
    const category = params.get('category') || '';

    const contactItems = [
        {
            Icon: Mail,
            label: 'Email',
            value: companyInformation.email,
            href: companyInformation.email
                ? `mailto:${companyInformation.email}`
                : null,
        },
        {
            Icon: Phone,
            label: 'Telephone',
            value: companyInformation.phone,
            href: companyInformation.phone
                ? `tel:${companyInformation.phone}`
                : null,
        },
        {
            Icon: MapPin,
            label: 'Office location',
            value: companyInformation.address,
        },
        {
            Icon: Clock3,
            label: 'Office hours',
            value: companyInformation.officeHours,
        },
    ];

    return (
        <div className="contact-page">
            <PageHero
                eyebrow="Connect with ECCOMIIMOS"
                title="Great things begin with a conversation."
                description="Explore your next property opportunity or tell us about your proposed construction project."
                image={companyImages.contact}
                breadcrumbs={[{ label: 'Contact us' }]}
            />

            <section className="info-section info-section--cream">
                <div className="container contact-layout">
                    <aside className="contact-information">
                        <span className="eyebrow">
                            Get in touch
                        </span>

                        <h2>We welcome your ideas.</h2>

                        <p>
                            Contact information will be
                            published once the company has
                            confirmed its official details.
                        </p>

                        <div className="contact-information__items">
                            {contactItems.map(item => (
                                <div key={item.label}>
                                    <span className="contact-information__icon">
                                        <item.Icon
                                            size={22}
                                            strokeWidth={1.5}
                                        />
                                    </span>

                                    <div>
                                        <strong>{item.label}</strong>

                                        {item.href ? (
                                            <a href={item.href}>
                                                {item.value}
                                            </a>
                                        ) : (
                                            <span>
                                                {item.value ||
                                                    'To be confirmed'}
                                            </span>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>

                        <div className="contact-information__help">
                            <MessageCircle
                                size={30}
                                strokeWidth={1.4}
                            />

                            <h3>Have a quick question?</h3>

                            <p>
                                Explore frequently asked
                                questions about our website
                                and proposed services.
                            </p>

                            <Link to="/faqs">
                                Browse FAQs
                                <ArrowUpRight size={18} />
                            </Link>
                        </div>
                    </aside>

                    <ContactForm
                        key={category}
                        initialCategory={category}
                    />
                </div>
            </section>

            <section className="info-section info-section--white">
                <div className="container">
                    <div className="info-heading">
                        <span className="eyebrow">
                            Explore your options
                        </span>

                        <h2>How can we help?</h2>
                    </div>

                    <div className="contact-options">
                        <article>
                            <Building2
                                size={32}
                                strokeWidth={1.4}
                            />

                            <h3>Find your next property.</h3>

                            <p>
                                Browse residential, commercial
                                and land property listings.
                            </p>

                            <Link to="/properties">
                                Explore properties
                                <ArrowUpRight size={18} />
                            </Link>
                        </article>

                        <article>
                            <HardHat
                                size={32}
                                strokeWidth={1.4}
                            />

                            <h3>Plan your next project.</h3>

                            <p>
                                Explore construction and
                                development service categories.
                            </p>

                            <Link to="/construction">
                                Explore construction
                                <ArrowUpRight size={18} />
                            </Link>
                        </article>
                    </div>
                </div>
            </section>
        </div>
    );
}
