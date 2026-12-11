import { useState } from 'react';
import { Check, ImagePlus, Save } from 'lucide-react';

import { usePropertyPreview } from '../../hooks/usePropertyPreview.js';

import {
    createPreviewId,
    optionalNumber,
    slugify,
} from '../../utils/management.utils.js';

import '../common/Management.css';
import './PropertyForm.css';

const defaults = {
    title: '',
    slug: '',
    reference: '',
    categoryId: '',
    locationId: '',
    price: '',
    currency: 'KES',
    listingType: 'sale',
    bedrooms: '',
    bathrooms: '',
    area: '',
    description: '',
    publication: 'draft',
    availability: 'available',
    featured: false,
    amenityIds: [],
    mediaIds: [],
};

export default function PropertyForm({
    property,
    onSave,
    onCancel,
}) {
    const store = usePropertyPreview();

    const [form, setForm] = useState(
        () => ({ ...defaults, ...property }),
    );

    const [error, setError] = useState('');

    function change(name, value) {
        setError('');

        setForm(current => ({
            ...current,
            [name]: value,
        }));
    }

    function toggle(name, id) {
        setForm(current => ({
            ...current,
            [name]: current[name].includes(id)
                ? current[name].filter(value => value !== id)
                : [...current[name], id],
        }));
    }

    function submit(event) {
        event.preventDefault();

        if (!store.enabled) return;

        const title = form.title.trim();
        const slug = slugify(form.slug || title);
        const reference = form.reference.trim().toUpperCase();

        if (!title || !slug || !reference) {
            setError('Title, slug and reference are required.');
            return;
        }

        if (
            !store.categories.some(
                item => item.id === form.categoryId,
            ) ||
            !store.locations.some(
                item => item.id === form.locationId,
            )
        ) {
            setError('Select a valid category and location.');
            return;
        }

        if (store.properties.some(item =>
            item.id !== property?.id &&
            (
                item.slug === slug ||
                item.reference.toUpperCase() === reference
            ),
        )) {
            setError('The slug or property reference already exists.');
            return;
        }

        const numbers = {
            price: optionalNumber(form.price),
            bedrooms: optionalNumber(form.bedrooms),
            bathrooms: optionalNumber(form.bathrooms),
            area: optionalNumber(form.area),
        };

        if (Object.values(numbers).some(value =>
            value !== null &&
            (!Number.isFinite(value) || value < 0),
        )) {
            setError('Numeric values must be valid and non-negative.');
            return;
        }

        if (
            [numbers.bedrooms, numbers.bathrooms].some(value =>
                value !== null && !Number.isInteger(value),
            )
        ) {
            setError('Bedroom and bathroom counts must be whole numbers.');
            return;
        }

        if (form.publication === 'published') {
            const category = store.categories.find(
                item => item.id === form.categoryId,
            );

            const location = store.locations.find(
                item => item.id === form.locationId,
            );

            if (!category?.active || !location?.active) {
                setError('Published properties require an active category and location.');
                return;
            }

            if (!form.description.trim() || !form.mediaIds.length) {
                setError('Published properties require a description and at least one image.');
                return;
            }
        }

        onSave({
            ...form,
            ...numbers,
            id: property?.id || createPreviewId('property'),
            title,
            slug,
            reference,
            description: form.description.trim(),
        });
    }

    return (
        <form
            className="management-form property-form"
            onSubmit={submit}
        >
            <div className="management-notice">
                Development preview. Use fictional property
                information only. Changes are temporary.
            </div>

            <div className="admin-field">
                <label htmlFor="property-title">Property title</label>

                <input
                    id="property-title"
                    required
                    maxLength={180}
                    value={form.title}
                    onChange={event =>
                        change('title', event.target.value)
                    }
                />
            </div>

            <div className="management-form-grid">
                <div className="admin-field">
                    <label htmlFor="property-reference">
                        Property reference
                    </label>

                    <input
                        id="property-reference"
                        required
                        maxLength={60}
                        value={form.reference}
                        placeholder="DEMO-005"
                        onChange={event =>
                            change('reference', event.target.value)
                        }
                    />
                </div>

                <div className="admin-field">
                    <label htmlFor="property-slug">URL slug</label>

                    <input
                        id="property-slug"
                        maxLength={180}
                        value={form.slug}
                        placeholder={slugify(form.title)}
                        onChange={event =>
                            change('slug', event.target.value)
                        }
                    />
                </div>

                <div className="admin-field">
                    <label htmlFor="property-category">Category</label>

                    <select
                        id="property-category"
                        required
                        value={form.categoryId}
                        onChange={event =>
                            change('categoryId', event.target.value)
                        }
                    >
                        <option value="">Select category</option>

                        {store.categories
                            .filter(item =>
                                item.active ||
                                item.id === form.categoryId,
                            )
                            .map(item => (
                                <option key={item.id} value={item.id}>
                                    {item.name}
                                    {!item.active && ' (inactive)'}
                                </option>
                            ))}
                    </select>
                </div>

                <div className="admin-field">
                    <label htmlFor="property-location">Location</label>

                    <select
                        id="property-location"
                        required
                        value={form.locationId}
                        onChange={event =>
                            change('locationId', event.target.value)
                        }
                    >
                        <option value="">Select location</option>

                        {store.locations
                            .filter(item =>
                                item.active ||
                                item.id === form.locationId,
                            )
                            .map(item => (
                                <option key={item.id} value={item.id}>
                                    {item.name}
                                    {!item.active && ' (inactive)'}
                                </option>
                            ))}
                    </select>
                </div>

                <div className="admin-field">
                    <label htmlFor="property-price">
                        Asking price (KES)
                    </label>

                    <input
                        id="property-price"
                        type="number"
                        min="0"
                        step="1"
                        max="999999999999"
                        value={form.price ?? ''}
                        placeholder="Price on request"
                        onChange={event =>
                            change('price', event.target.value)
                        }
                    />
                </div>

                <div className="admin-field">
                    <label htmlFor="property-area">
                        Floor or land area (m2)
                    </label>

                    <input
                        id="property-area"
                        type="number"
                        min="0"
                        step="0.01"
                        value={form.area ?? ''}
                        onChange={event =>
                            change('area', event.target.value)
                        }
                    />
                </div>

                {['bedrooms', 'bathrooms'].map(name => (
                    <div className="admin-field" key={name}>
                        <label htmlFor={`property-${name}`}>
                            {name === 'bedrooms'
                                ? 'Bedrooms'
                                : 'Bathrooms'}
                        </label>

                        <input
                            id={`property-${name}`}
                            type="number"
                            min="0"
                            max="1000"
                            step="1"
                            value={form[name] ?? ''}
                            onChange={event =>
                                change(name, event.target.value)
                            }
                        />
                    </div>
                ))}

                <div className="admin-field">
                    <label htmlFor="property-publication">
                        Publication
                    </label>

                    <select
                        id="property-publication"
                        value={form.publication}
                        onChange={event =>
                            change('publication', event.target.value)
                        }
                    >
                        <option value="draft">Draft</option>
                        <option value="published">Published</option>
                        <option value="archived">Archived</option>
                    </select>
                </div>

                <div className="admin-field">
                    <label htmlFor="property-availability">
                        Availability
                    </label>

                    <select
                        id="property-availability"
                        value={form.availability}
                        onChange={event =>
                            change('availability', event.target.value)
                        }
                    >
                        <option value="available">Available</option>
                        <option value="reserved">Reserved</option>
                        <option value="sold">Sold</option>
                        <option value="unavailable">Unavailable</option>
                    </select>
                </div>
            </div>

            <div className="admin-field">
                <label htmlFor="property-description">
                    Description
                </label>

                <textarea
                    id="property-description"
                    maxLength={10000}
                    value={form.description}
                    onChange={event =>
                        change('description', event.target.value)
                    }
                />
            </div>

            <fieldset className="property-form__fieldset">
                <legend>Amenities</legend>

                <div className="property-form__amenities">
                    {store.amenities
                        .filter(item =>
                            item.active ||
                            form.amenityIds.includes(item.id),
                        )
                        .map(item => (
                            <label
                                className="management-checkbox"
                                key={item.id}
                            >
                                <input
                                    type="checkbox"
                                    checked={form.amenityIds.includes(item.id)}
                                    onChange={() =>
                                        toggle('amenityIds', item.id)
                                    }
                                />

                                {item.name}
                            </label>
                        ))}
                </div>
            </fieldset>

            <fieldset className="property-form__fieldset">
                <legend>Property gallery</legend>

                <p className="admin-muted">
                    Select images from the media library.
                    The first selected image is the cover.
                </p>

                <div className="property-form__media">
                    {store.media.map(item => {
                        const index = form.mediaIds.indexOf(item.id);
                        const selected = index !== -1;

                        return (
                            <button
                                key={item.id}
                                type="button"
                                aria-pressed={selected}
                                className={selected ? 'is-selected' : ''}
                                onClick={() =>
                                    toggle('mediaIds', item.id)
                                }
                            >
                                <img
                                    src={item.url}
                                    alt={item.alt || item.name}
                                    loading="lazy"
                                />

                                <span>{item.name}</span>

                                {selected && (
                                    <small>
                                        <Check size={13} />
                                        {index === 0
                                            ? 'Cover'
                                            : `Image ${index + 1}`}
                                    </small>
                                )}
                            </button>
                        );
                    })}

                    {!store.media.length && (
                        <p>
                            <ImagePlus size={18} />
                            Add images in the media library first.
                        </p>
                    )}
                </div>
            </fieldset>

            <label className="management-checkbox">
                <input
                    type="checkbox"
                    checked={form.featured}
                    onChange={event =>
                        change('featured', event.target.checked)
                    }
                />

                Feature this property on the website
            </label>

            {error && (
                <div className="management-form__error" role="alert">
                    {error}
                </div>
            )}

            <div className="management-form__footer">
                <button
                    type="button"
                    className="admin-button admin-button--secondary"
                    onClick={onCancel}
                >
                    Cancel
                </button>

                <button
                    type="submit"
                    className="admin-button admin-button--primary"
                    disabled={!store.enabled}
                >
                    <Save size={16} />
                    Save preview
                </button>
            </div>
        </form>
    );
}
