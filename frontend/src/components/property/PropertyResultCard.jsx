import PropertyCard from './PropertyCard.jsx';
import SavePropertyButton from './SavePropertyButton.jsx';

import './PropertyResultCard.css';

export default function PropertyResultCard({ property }) {
    return (
        <div className="property-result-card">
            <PropertyCard property={property} />

            <div className="property-result-card__save">
                <SavePropertyButton property={property} compact />
            </div>
        </div>
    );
}
