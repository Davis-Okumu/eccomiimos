import {
    Link,
    useLocation,
    useParams,
} from 'react-router-dom';

import {
    ArrowLeft,
    ArrowUpRight,
    Check,
    ShieldCheck,
    ClipboardCheck,
} from 'lucide-react';

import PageHero from '../../components/common/PageHero.jsx';
import ServiceCard from '../../components/service/ServiceCard.jsx';
import ConstructionProcess from '../../components/service/ConstructionProcess.jsx';
import QuotationRequestForm from '../../components/forms/QuotationRequestForm.jsx';

import {
    findService,
    findRelatedServices,
} from '../../data/construction.data.js';

import { usePageTitle } from '../../hooks/usePageTitle.js';

import './ServiceDetailsPage.css';

export default function ServiceDetailsPage() {
    const { slug } = useParams();
    const location = useLocation();

    const basePath = location.pathname.startsWith('/services')
        ? '/services'
        : '/construction';

    const service = findService(slug);

    usePageTitle(service?.title || 'Service unavailable');

    if (!service) {
        return (
            <section className="section service-unavailable">
                <div className="container">
                    <span className="eyebrow">Service unavailable</span>
                    <h1>This service could not be found.</h1>
                    <p>
                        The requested service may not have been
                        published.
                    </p>

                    <Link to={basePath}>
                        <ArrowLeft size={18} />
                        Explore services
                    </Link>
                </div>
            </section>
        );
    }

    const related = findRelatedServices(service);

    return (
        <div className="service-details-page">
            <PageHero
                eyebrow={service.category}
                title={service.title}
                description={service.summary}
                image={service.image}
                breadcrumbs={[
                    {
                        label: 'Construction services',
                        to: basePath,
                    },
                    { label: service.title },
                ]}
            />

            <section className="section service-details-section">
                <div className="container service-details-layout">
                    <div className="service-details-main">
                        <p className="construction-demo-note">
                            Illustrative service description.
                            Confirm the actual service scope with
                            the company before commissioning work.
                        </p>

                        <article className="service-details-panel">
                            <span className="eyebrow">
                                Service overview
                            </span>

                            <h2>Designed around your requirements.</h2>
                            <p>{service.description}</p>

                            <img
                                src={service.image}
                                alt="Illustrative construction service"
                                loading="lazy"
                                onError={event => {
                                    event.currentTarget.hidden = true;
                                }}
                            />
                        </article>

                        <article className="service-details-panel">
                            <h2>Proposed scope of work</h2>

                            <div className="service-details-scope">
                                {service.scope.map(item => (
                                    <div key={item}>
                                        <Check size={19} />
                                        <span>{item}</span>
                                    </div>
                                ))}
                            </div>

                            <p>
                                Final scope, timelines, pricing
                                and responsibilities are established
                                through an agreed project quotation.
                            </p>
                        </article>

                        <div className="service-details-values">
                            <article>
                                <ClipboardCheck size={30} strokeWidth={1.4} />
                                <h3>Defined requirements</h3>
                                <p>
                                    Establish a clear scope before
                                    project commencement.
                                </p>
                            </article>

                            <article>
                                <ShieldCheck size={30} strokeWidth={1.4} />
                                <h3>Responsible planning</h3>
                                <p>
                                    Identify relevant professional,
                                    regulatory and site requirements.
                                </p>
                            </article>
                        </div>

                        <Link
                            to="/projects"
                            className="service-details-project-link"
                        >
                            Explore the project portfolio
                            <ArrowUpRight size={20} />
                        </Link>
                    </div>

                    <QuotationRequestForm
                        key={service.id}
                        service={service}
                    />
                </div>
            </section>

            <ConstructionProcess />

            {related.length > 0 && (
                <section className="section">
                    <div className="container">
                        <div className="construction-collection__heading">
                            <span className="eyebrow">
                                Explore further
                            </span>
                            <h2>Related construction services.</h2>
                        </div>

                        <div className="construction-services-grid">
                            {related.map(item => (
                                <ServiceCard
                                    key={item.id}
                                    service={item}
                                    basePath={basePath}
                                />
                            ))}
                        </div>
                    </div>
                </section>
            )}
        </div>
    );
}
