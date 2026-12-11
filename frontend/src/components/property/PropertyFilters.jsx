import { Search, SlidersHorizontal, X } from 'lucide-react';

import {
    propertyTypes,
    propertyLocations,
} from '../../data/properties.data.js';

import './PropertyFilters.css';

export default function PropertyFilters({
    filters,
    onApply,
    onClear,
    onClose,
}) {
    function submit(event) {
        event.preventDefault();

        const data = new FormData(event.currentTarget);

        onApply({
            q: String(data.get('q') || '').trim(),
            type: String(data.get('type') || ''),
            location: String(data.get('location') || ''),
            minPrice: String(data.get('minPrice') || ''),
            maxPrice: String(data.get('maxPrice') || ''),
            bedrooms: String(data.get('bedrooms') || ''),
            saved: data.get('saved') === '1' ? '1' : '',
        });
    }

    return (
        <form className="catalogue-filters" onSubmit={submit}>
            <div className="catalogue-filters__heading">
                <SlidersHorizontal size={19} />
                <h2>Refine your search</h2>

                {onClose && (
                    <button
                        type="button"
                        className="catalogue-filters__close"
                        onClick={onClose}
                        aria-label="Close filters"
                    >
                        <X size={21} />
                    </button>
                )}
            </div>

            <label>
                Keyword
                <div className="catalogue-filters__search">
                    <Search size={17} />

                    <input
                        name="q"
                        defaultValue={filters.q}
                        placeholder="Search properties..."
                        maxLength={150}
                    />
                </div>
            </label>

            <label>
                Property type
                <select name="type" defaultValue={filters.type}>
                    <option value="">All property types</option>

                    {propertyTypes.map(type => (
                        <option key={type.value} value={type.value}>
                            {type.label}
                        </option>
                    ))}
                </select>
            </label>

            <label>
                Location
                <select name="location" defaultValue={filters.location}>
                    <option value="">All locations</option>

                    {propertyLocations.map(location => (
                        <option key={location}>{location}</option>
                    ))}
                </select>
            </label>

            <fieldset>
                <legend>Price range (KES)</legend>

                <label>
                    Minimum price
                    <input
                        name="minPrice"
                        type="number"
                        min="0"
                        max="100000000000"
                        defaultValue={filters.minPrice}
                        placeholder="No minimum"
                    />
                </label>

                <label>
                    Maximum price
                    <input
                        name="maxPrice"
                        type="number"
                        min="0"
                        max="100000000000"
                        defaultValue={filters.maxPrice}
                        placeholder="No maximum"
                    />
                </label>
            </fieldset>

            <label>
                Bedrooms
                <select
                    name="bedrooms"
                    defaultValue={filters.bedrooms}
                >
                    <option value="">Any bedrooms</option>

                    {[1, 2, 3, 4, 5, 6].map(value => (
                        <option key={value} value={value}>
                            {value}+ bedrooms
                        </option>
                    ))}
                </select>
            </label>

            <label className="catalogue-filters__checkbox">
                <input
                    type="checkbox"
                    name="saved"
                    value="1"
                    defaultChecked={filters.saved}
                />
                Show saved properties only
            </label>

            <button className="catalogue-filters__apply" type="submit">
                <Search size={18} />
                Apply Filters
            </button>

            <button
                className="catalogue-filters__reset"
                type="button"
                onClick={onClear}
            >
                Clear all filters
            </button>
        </form>
    );
}
