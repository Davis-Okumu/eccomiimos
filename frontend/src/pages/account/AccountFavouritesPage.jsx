import { Link } from 'react-router-dom';
import { Heart, ArrowUpRight } from 'lucide-react';

import AccountSection from '../../components/account/AccountSection.jsx';
import AccountEmptyState from '../../components/account/AccountEmptyState.jsx';
import PropertyResultCard from '../../components/property/PropertyResultCard.jsx';
import useSavedProperties from '../../hooks/useSavedProperties.js';
import { properties } from '../../data/properties.data.js';
import { usePageTitle } from '../../hooks/usePageTitle.js';

import './AccountFavouritesPage.css';

export default function AccountFavouritesPage() {
    usePageTitle('Saved properties');

    const { savedIds, toggleSavedProperty } =
        useSavedProperties();

    const favourites = properties.filter(
        property => savedIds.includes(property.id),
    );

    const unavailable = savedIds.filter(
        id => !properties.some(property => property.id === id),
    );

    return (
        <AccountSection
            title="Saved properties"
            description={`${savedIds.length} properties saved in this browser.`}
            action={
                <Link
                    to="/properties"
                    className="account-favourites__browse"
                >
                    Browse properties
                    <ArrowUpRight size={16} />
                </Link>
            }
        >
            <div className="account-favourites__notice">
                Saved properties are stored locally in this browser.
                They are not yet synchronized with a customer account.
            </div>

            {favourites.length ? (
                <div className="account-favourites__grid">
                    {favourites.map(property => (
                        <PropertyResultCard
                            key={property.id}
                            property={property}
                        />
                    ))}
                </div>
            ) : (
                <AccountEmptyState
                    icon={Heart}
                    title="Your collection starts here."
                    description="Save properties from the catalogue to return to them later."
                    actionLabel="Explore properties"
                    actionTo="/properties"
                />
            )}

            {unavailable.length > 0 && (
                <div className="account-favourites__unavailable">
                    <h3>Unavailable saved listings</h3>

                    <p>
                        These saved listings are not present in
                        the current preview catalogue.
                    </p>

                    {unavailable.map(id => (
                        <div key={id}>
                            <span>Unavailable property</span>

                            <button
                                type="button"
                                onClick={() => toggleSavedProperty(id)}
                            >
                                Remove
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </AccountSection>
    );
}
