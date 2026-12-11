import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

import SectionHeading from '../../components/common/SectionHeading.jsx';
import PropertyCard from '../../components/property/PropertyCard.jsx';
import Button from '../../components/common/Button.jsx';

import {
    featuredProperties,
    propertyCategories,
} from '../../data/home.data.js';

import './FeaturedProperties.css';

export default function FeaturedProperties() {
    return (
        <section className="section featured-properties">
            <div className="container">
                <div className="home-section-top">
                    <SectionHeading
                        eyebrow="Curated real estate"
                        title="Discover exceptional spaces."
                        description="Explore properties and development opportunities suited to your ambitions."
                    />

                    <Button
                        to="/properties"
                        variant="outline"
                        icon={ArrowUpRight}
                    >
                        View All Properties
                    </Button>
                </div>

                {featuredProperties.length > 0 ? (
                    <>
                        <p className="preview-notice">
                            Development preview: illustrative listings,
                            locations and prices.
                        </p>

                        <div className="grid-3">
                            {featuredProperties.map(property => (
                                <PropertyCard
                                    key={property.id}
                                    property={property}
                                />
                            ))}
                        </div>
                    </>
                ) : (
                    <div className="home-empty-state">
                        <h3>Discover your next property</h3>
                        <p>Contact us to discuss available opportunities.</p>
                        <Button to="/contact">Make an Enquiry</Button>
                    </div>
                )}

                <div className="property-category-heading">
                    <span className="eyebrow">Explore by category</span>
                    <h3>Find a space that fits your vision.</h3>
                </div>

                <div className="grid-4">
                    {propertyCategories.map(category => (
                        <Link
                            className="property-category"
                            key={category.type}
                            to={`/properties?type=${category.type}`}
                        >
                            <img
                                src={category.image}
                                alt=""
                                loading="lazy"
                                onError={event => {
                                    event.currentTarget.hidden = true;
                                }}
                            />

                            <div className="property-category__content">
                                <h4>{category.title}</h4>
                                <p>{category.description}</p>
                                <ArrowUpRight size={23} />
                            </div>
                        </Link>
                    ))}
                </div>
            </div>
        </section>
    );
}
