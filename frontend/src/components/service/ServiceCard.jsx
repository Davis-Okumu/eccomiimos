import { Link } from 'react-router-dom';

import {
    House,
    Building2,
    Hammer,
    ClipboardList,
    Ruler,
    Map,
    ArrowUpRight,
} from 'lucide-react';

import './ServiceCard.css';

const icons = {
    house: House,
    building: Building2,
    hammer: Hammer,
    clipboard: ClipboardList,
    ruler: Ruler,
    land: Map,
};

export default function ServiceCard({
    service,
    basePath = '/construction',
}) {
    const Icon = icons[service.icon] || Building2;

    return (
        <article className="construction-service-card">
            <Link
                to={`${basePath}/${service.slug}`}
                className="construction-service-card__image"
                aria-label={`Explore ${service.title}`}
            >
                <img
                    src={service.image}
                    alt=""
                    loading="lazy"
                    onError={event => {
                        event.currentTarget.hidden = true;
                    }}
                />

                <span className="construction-service-card__icon">
                    <Icon size={27} strokeWidth={1.4} />
                </span>
            </Link>

            <div className="construction-service-card__body">
                <span className="eyebrow">
                    {service.category}
                </span>

                <h3>{service.title}</h3>
                <p>{service.summary}</p>

                <Link
                    to={`${basePath}/${service.slug}`}
                    className="construction-service-card__link"
                >
                    Explore service
                    <ArrowUpRight size={18} />
                </Link>
            </div>
        </article>
    );
}
