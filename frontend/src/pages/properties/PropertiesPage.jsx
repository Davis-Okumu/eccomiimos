import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import {
    Grid2X2,
    List,
    Heart,
    SlidersHorizontal,
    SearchX,
    ArrowUpRight,
} from 'lucide-react';

import PageHero from '../../components/common/PageHero.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import PropertyFilters from '../../components/property/PropertyFilters.jsx';
import PropertyResultCard from '../../components/property/PropertyResultCard.jsx';

import useSavedProperties from '../../hooks/useSavedProperties.js';
import { usePageTitle } from '../../hooks/usePageTitle.js';

import { properties } from '../../data/properties.data.js';
import { homeImages } from '../../data/home.data.js';

import {
    readPropertyFilters,
    filterProperties,
    countPropertyFilters,
} from '../../utils/property.utils.js';

import './PropertiesPage.css';

const PAGE_SIZE = 6;

export default function PropertiesPage() {
    usePageTitle('Explore Properties');

    const [params, setParams] = useSearchParams();
    const [view, setView] = useState('grid');
    const [mobileFilters, setMobileFilters] = useState(false);

    const { savedIds } = useSavedProperties();

    const filters = readPropertyFilters(params);
    const filterCount = countPropertyFilters(filters);

    const results = useMemo(
        () => filterProperties(
            properties,
            readPropertyFilters(params),
            savedIds,
        ),
        [params, savedIds],
    );

    const totalPages = Math.max(
        1,
        Math.ceil(results.length / PAGE_SIZE),
    );

    const requestedPage = Number(params.get('page')) || 1;

    const page = Math.max(
        1,
        Math.min(totalPages, Math.floor(requestedPage)),
    );

    const visible = results.slice(
        (page - 1) * PAGE_SIZE,
        page * PAGE_SIZE,
    );

    function update(values, resetPage = true) {
        setParams(previous => {
            const next = new URLSearchParams(previous);

            for (const [key, value] of Object.entries(values)) {
                if (value) next.set(key, value);
                else next.delete(key);
            }

            if (resetPage) next.delete('page');

            return next;
        });

        setMobileFilters(false);
    }

    function clear() {
        setParams({});
        setMobileFilters(false);
    }

    const filterKey = params.toString();

    return (
        <div className="properties-page">
            <PageHero
                eyebrow="Curated real estate"
                title="Find your next exceptional space."
                description="Explore residential, commercial and land opportunities suited to your vision."
                image={homeImages.hero}
                breadcrumbs={[{ label: 'Properties' }]}
            />

            <section className="section catalogue-section">
                <div className="container">
                    <div className="catalogue-intro">
                        <div>
                            <span className="eyebrow">Property collection</span>
                            <h2>Explore our properties.</h2>
                        </div>

                        <button
                            type="button"
                            className="catalogue-saved"
                            aria-pressed={filters.saved}
                            onClick={() => update({
                                saved: filters.saved ? '' : '1',
                            })}
                        >
                            <Heart
                                size={19}
                                fill={filters.saved ? 'currentColor' : 'none'}
                            />
                            Saved properties ({savedIds.length})
                        </button>
                    </div>

                    {properties.length > 0 && (
                        <p className="preview-notice">
                            Development preview: all listings, prices,
                            locations and photographs are illustrative.
                        </p>
                    )}

                    <div className="catalogue-layout">
                        <aside className="catalogue-sidebar">
                            <PropertyFilters
                                key={filterKey}
                                filters={filters}
                                onApply={update}
                                onClear={clear}
                            />
                        </aside>

                        <div className="catalogue-main">
                            <div className="catalogue-toolbar">
                                <div>
                                    <strong>
                                        {results.length} properties
                                    </strong>

                                    <small>
                                        {filterCount > 0
                                            ? `${filterCount} active filters`
                                            : 'Explore the collection'}
                                    </small>
                                </div>

                                <div className="catalogue-toolbar__actions">
                                    <button
                                        type="button"
                                        className="catalogue-mobile-filter"
                                        onClick={() => setMobileFilters(
                                            value => !value,
                                        )}
                                        aria-expanded={mobileFilters}
                                    >
                                        <SlidersHorizontal size={18} />
                                        Filters
                                    </button>

                                    <select
                                        aria-label="Sort properties"
                                        value={filters.sort}
                                        onChange={event => update({
                                            sort: event.target.value,
                                        })}
                                    >
                                        <option value="featured">Featured</option>
                                        <option value="price-asc">Price: Low to high</option>
                                        <option value="price-desc">Price: High to low</option>
                                        <option value="area-desc">Largest area</option>
                                        <option value="name">Name: A to Z</option>
                                    </select>

                                    <div className="catalogue-view">
                                        <button
                                            type="button"
                                            aria-label="Grid view"
                                            aria-pressed={view === 'grid'}
                                            onClick={() => setView('grid')}
                                        >
                                            <Grid2X2 size={18} />
                                        </button>

                                        <button
                                            type="button"
                                            aria-label="List view"
                                            aria-pressed={view === 'list'}
                                            onClick={() => setView('list')}
                                        >
                                            <List size={20} />
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {mobileFilters && (
                                <div className="catalogue-mobile-panel">
                                    <PropertyFilters
                                        key={`mobile-${filterKey}`}
                                        filters={filters}
                                        onApply={update}
                                        onClear={clear}
                                        onClose={() => setMobileFilters(false)}
                                    />
                                </div>
                            )}

                            {filters.minPrice &&
                             filters.maxPrice &&
                             Number(filters.minPrice) >
                             Number(filters.maxPrice) && (
                                <p role="alert" className="catalogue-warning">
                                    Minimum price must not exceed maximum price.
                                </p>
                            )}

                            {visible.length > 0 ? (
                                <>
                                    <div className={`catalogue-results catalogue-results--${view}`}>
                                        {visible.map(property => (
                                            <PropertyResultCard
                                                key={property.id}
                                                property={property}
                                            />
                                        ))}
                                    </div>

                                    <Pagination
                                        page={page}
                                        totalPages={totalPages}
                                        onChange={value => update(
                                            { page: String(value) },
                                            false,
                                        )}
                                    />
                                </>
                            ) : (
                                <div className="catalogue-empty">
                                    <SearchX size={45} strokeWidth={1.2} />

                                    <h3>
                                        {properties.length
                                            ? 'No matching properties'
                                            : 'Discover your next opportunity'}
                                    </h3>

                                    <p>
                                        {properties.length
                                            ? 'Try adjusting your search criteria.'
                                            : 'Published property listings will appear here.'}
                                    </p>

                                    {filterCount > 0 && (
                                        <button type="button" onClick={clear}>
                                            Clear filters
                                        </button>
                                    )}

                                    <Link to="/contact">
                                        Contact our team
                                        <ArrowUpRight size={17} />
                                    </Link>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </section>
        </div>
    );
}
