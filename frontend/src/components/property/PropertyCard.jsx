import { Link } from 'react-router-dom';

import {
    ArrowUpRight,
    BedDouble,
    Bath,
    Maximize,
    MapPin,
} from 'lucide-react';

import { formatCurrency } from '../../utils/format.utils.js';

import './PropertyCard.css';

export default function PropertyCard({ property }) {
    const path = `/properties/${property.slug}`;

    return (
        <article className="property-card">
            <Link
                to={path}
                className="property-card__image"
                aria-label={`View ${property.title}`}
            >
                <img
                    src={property.image}
                    alt={property.title}
                    loading="lazy"
                    decoding="async"
                    onError={event => {
                        event.currentTarget.hidden = true;
                    }}
                />

                <span className="property-card__status">
                    {property.status}
                </span>

                {property.isDemo && (
                    <span className="property-card__demo">
                        Demo listing
                    </span>
                )}

                <span className="property-card__arrow">
                    <ArrowUpRight size={21} />
                </span>
            </Link>

            <div className="property-card__content">
                <div className="property-card__type">
                    {property.label}
                </div>

                <h3>
                    <Link to={path}>{property.title}</Link>
                </h3>

                <p className="property-card__location">
                    <MapPin size={15} />
                    {property.location}
                </p>

                <div className="property-card__features">
                    {property.bedrooms != null && (
                        <span>
                            <BedDouble size={18} />
                            {property.bedrooms} Beds
                        </span>
                    )}

                    {property.bathrooms != null && (
                        <span>
                            <Bath size={18} />
                            {property.bathrooms} Baths
                        </span>
                    )}

                    {property.area != null && (
                        <span>
                            <Maximize size={17} />
                            {property.area} m&sup2;
                        </span>
                    )}
                </div>

                <div className="property-card__bottom">
                    <strong>
                        {formatCurrency(
                            property.price,
                            property.currency,
                        )}
                    </strong>

                    <Link to={path}>
                        Details
                        <ArrowUpRight size={15} />
                    </Link>
                </div>
            </div>
        </article>
    );
}
