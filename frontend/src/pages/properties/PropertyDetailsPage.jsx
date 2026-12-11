import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import {
    ArrowLeft,
    ArrowUpRight,
    MapPin,
    BedDouble,
    Bath,
    Maximize,
    Building2,
    Check,
    Share2,
    ChevronRight,
    FileText,
} from 'lucide-react';

import PropertyGallery from '../../components/property/PropertyGallery.jsx';
import PropertyEnquiry from '../../components/property/PropertyEnquiry.jsx';
import PropertyResultCard from '../../components/property/PropertyResultCard.jsx';
import SavePropertyButton from '../../components/property/SavePropertyButton.jsx';

import {
    findProperty,
    findRelatedProperties,
} from '../../data/properties.data.js';

import { formatCurrency } from '../../utils/format.utils.js';
import { usePageTitle } from '../../hooks/usePageTitle.js';

import './PropertyDetailsPage.css';

function PropertyDetails({ property }) {
    const [shareNotice, setShareNotice] = useState('');

    const related = findRelatedProperties(property);

    const features = [
        {
            icon: Building2,
            label: 'Property type',
            value: property.label,
        },
        {
            icon: BedDouble,
            label: 'Bedrooms',
            value: property.bedrooms,
        },
        {
            icon: Bath,
            label: 'Bathrooms',
            value: property.bathrooms,
        },
        {
            icon: Maximize,
            label: property.type === 'land' ? 'Land area' : 'Floor area',
            value: property.area != null
                ? `${property.area} m²`
                : null,
        },
    ].filter(item => item.value != null);

    async function share() {
        try {
            if (navigator.share) {
                await navigator.share({
                    title: property.title,
                    url: window.location.href,
                });

                setShareNotice('');
            } else if (navigator.clipboard) {
                await navigator.clipboard.writeText(
                    window.location.href,
                );

                setShareNotice('Property link copied.');
            } else {
                setShareNotice('Copy the URL from your address bar.');
            }
        } catch (error) {
            if (error.name !== 'AbortError') {
                setShareNotice('Copy the URL from your address bar.');
            }
        }
    }

    return (
        <div className="property-details-page">
            <section className="property-details-top">
                <div className="container">
                    <nav
                        className="property-details-breadcrumb"
                        aria-label="Breadcrumb"
                    >
                        <Link to="/">Home</Link>
                        <ChevronRight size={14} />
                        <Link to="/properties">Properties</Link>
                        <ChevronRight size={14} />
                        <span aria-current="page">{property.title}</span>
                    </nav>

                    <div className="property-details-heading">
                        <div>
                            <div className="property-details-tags">
                                <span>{property.status}</span>
                                {property.isDemo && <span>Demo listing</span>}
                            </div>

                            <h1>{property.title}</h1>

                            <p>
                                <MapPin size={18} />
                                {property.location}
                            </p>
                        </div>

                        <div className="property-details-price">
                            <small>Illustrative asking price</small>

                            <strong>
                                {formatCurrency(
                                    property.price,
                                    property.currency,
                                )}
                            </strong>
                        </div>
                    </div>

                    <div className="property-details-actions">
                        <SavePropertyButton property={property} />

                        <button type="button" onClick={share}>
                            <Share2 size={18} />
                            Share property
                        </button>

                        <span role="status">{shareNotice}</span>
                    </div>

                    <PropertyGallery
                        images={property.gallery}
                        title={property.title}
                    />

                    <p className="property-details-image-note">
                        Illustrative architectural photography.
                    </p>
                </div>
            </section>

            <section className="section property-details-content">
                <div className="container property-details-layout">
                    <div className="property-details-main">
                        <div className="property-detail-features">
                            {features.map(feature => {
                                const Icon = feature.icon;

                                return (
                                    <div key={feature.label}>
                                        <Icon size={25} strokeWidth={1.4} />
                                        <small>{feature.label}</small>
                                        <strong>{feature.value}</strong>
                                    </div>
                                );
                            })}
                        </div>

                        <article className="property-detail-panel">
                            <span className="eyebrow">Property overview</span>
                            <h2>Discover the possibilities.</h2>
                            <p>{property.description}</p>

                            <div className="property-reference">
                                <FileText size={17} />
                                Reference: {property.reference}
                            </div>
                        </article>

                        <article className="property-detail-panel">
                            <h2>Features & amenities</h2>

                            <div className="property-amenities">
                                {property.amenities.map(amenity => (
                                    <span key={amenity}>
                                        <Check size={18} />
                                        {amenity}
                                    </span>
                                ))}
                            </div>
                        </article>

                        <article className="property-detail-panel">
                            <h2>Property location</h2>

                            <div className="property-location-preview">
                                <MapPin size={38} strokeWidth={1.3} />
                                <strong>{property.location}</strong>

                                <p>
                                    Illustrative location. Exact addresses
                                    and verified map coordinates will be
                                    available for approved live listings.
                                </p>
                            </div>
                        </article>
                    </div>

                    <PropertyEnquiry property={property} />
                </div>
            </section>

            {related.length > 0 && (
                <section className="section property-related">
                    <div className="container">
                        <div className="property-related__heading">
                            <div>
                                <span className="eyebrow">
                                    Continue exploring
                                </span>
                                <h2>More exceptional spaces.</h2>
                            </div>

                            <Link to="/properties">
                                All properties
                                <ArrowUpRight size={18} />
                            </Link>
                        </div>

                        <div className="grid-3">
                            {related.map(item => (
                                <PropertyResultCard
                                    key={item.id}
                                    property={item}
                                />
                            ))}
                        </div>
                    </div>
                </section>
            )}
        </div>
    );
}

export default function PropertyDetailsPage() {
    const { slug } = useParams();
    const property = findProperty(slug);

    usePageTitle(property?.title || 'Property unavailable');

    if (!property) {
        return (
            <section className="section property-not-found">
                <div className="container">
                    <span className="eyebrow">Property unavailable</span>
                    <h1>This property could not be found.</h1>

                    <p>
                        The listing may be unavailable or has not
                        been published.
                    </p>

                    <Link to="/properties">
                        <ArrowLeft size={18} />
                        Explore properties
                    </Link>
                </div>
            </section>
        );
    }

    return (
        <PropertyDetails
            key={property.id}
            property={property}
        />
    );
}
