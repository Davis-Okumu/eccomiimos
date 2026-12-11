import StatusBadge from './StatusBadge.jsx';

import { usePropertyPreview } from '../../hooks/usePropertyPreview.js';
import { formatMoney } from '../../utils/management.utils.js';

import './PropertyRecordDetails.css';

export default function PropertyRecordDetails({ property }) {
    const store = usePropertyPreview();

    const category = store.categories.find(
        item => item.id === property.categoryId,
    );

    const location = store.locations.find(
        item => item.id === property.locationId,
    );

    const gallery = property.mediaIds
        .map(id => store.media.find(item => item.id === id))
        .filter(Boolean);

    const fields = [
        ['Reference', property.reference],
        ['Category', category?.name],
        ['Location', location?.name],
        ['Asking price', formatMoney(property.price)],
        ['Bedrooms', property.bedrooms],
        ['Bathrooms', property.bathrooms],
        ['Area', property.area === null ? null : `${property.area} m2`],
        ['URL slug', property.slug],
        ['Featured', property.featured ? 'Yes' : 'No'],
    ];

    return (
        <div className="property-record-details">
            <div className="property-record-details__statuses">
                <StatusBadge status={property.publication} />
                <StatusBadge status={property.availability} />
            </div>

            {gallery.length > 0 && (
                <div className="property-record-details__gallery">
                    {gallery.map(item => (
                        <img
                            key={item.id}
                            src={item.url}
                            alt={item.alt || item.name}
                        />
                    ))}
                </div>
            )}

            <dl className="management-detail-grid">
                {fields.map(([label, value]) => (
                    <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value ?? 'Not specified'}</dd>
                    </div>
                ))}
            </dl>

            <section>
                <h3 className="management-section-title">
                    Description
                </h3>

                <p>{property.description || 'No description.'}</p>
            </section>

            <section>
                <h3 className="management-section-title">
                    Amenities
                </h3>

                <div className="property-record-details__amenities">
                    {store.amenities
                        .filter(item =>
                            property.amenityIds.includes(item.id),
                        )
                        .map(item => (
                            <span key={item.id}>{item.name}</span>
                        ))}

                    {!property.amenityIds.length && (
                        <p>No amenities selected.</p>
                    )}
                </div>
            </section>
        </div>
    );
}
