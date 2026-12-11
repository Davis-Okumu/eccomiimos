import { useNavigate } from 'react-router-dom';

import {
    Search,
    MapPin,
    Building2,
    Wallet,
    BedDouble,
} from 'lucide-react';

import './PropertySearch.css';

const fields = [
    {
        name: 'type',
        label: 'Property type',
        icon: Building2,
        options: [
            ['', 'All property types'],
            ['house', 'Residential homes'],
            ['apartment', 'Apartments'],
            ['commercial', 'Commercial'],
            ['land', 'Land & plots'],
        ],
    },
    {
        name: 'location',
        label: 'Location',
        icon: MapPin,
        options: [
            ['', 'All locations'],
            ['Karen', 'Karen'],
            ['Westlands', 'Westlands'],
            ['Runda', 'Runda'],
            ['Nairobi', 'Nairobi'],
        ],
    },
    {
        name: 'maxPrice',
        label: 'Price range',
        icon: Wallet,
        options: [
            ['', 'Any price'],
            ['5000000', 'Up to KES 5M'],
            ['10000000', 'Up to KES 10M'],
            ['25000000', 'Up to KES 25M'],
            ['50000000', 'Up to KES 50M'],
        ],
    },
    {
        name: 'bedrooms',
        label: 'Bedrooms',
        icon: BedDouble,
        options: [
            ['', 'Any bedrooms'],
            ['1', '1+ bedrooms'],
            ['2', '2+ bedrooms'],
            ['3', '3+ bedrooms'],
            ['4', '4+ bedrooms'],
            ['5', '5+ bedrooms'],
        ],
    },
];

export default function PropertySearch() {
    const navigate = useNavigate();

    function search(event) {
        event.preventDefault();

        const values = new FormData(event.currentTarget);
        const params = new URLSearchParams();

        for (const [key, value] of values.entries()) {
            if (value) params.set(key, value);
        }

        const query = params.toString();

        navigate(`/properties${query ? `?${query}` : ''}`);
    }

    return (
        <section id="property-search" className="property-search">
            <div className="container">
                <div className="property-search__panel">
                    <div className="property-search__heading">
                        <h2>Find your ideal property.</h2>
                        <span>Explore the possibilities</span>
                    </div>

                    <form onSubmit={search} className="property-search__form">
                        {fields.map(field => {
                            const Icon = field.icon;

                            return (
                                <label key={field.name}>
                                    <span>
                                        <Icon size={16} />
                                        {field.label}
                                    </span>

                                    <select name={field.name}>
                                        {field.options.map(([value, label]) => (
                                            <option key={value} value={value}>
                                                {label}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            );
                        })}

                        <button type="submit">
                            <Search size={19} />
                            Search
                        </button>
                    </form>
                </div>
            </div>
        </section>
    );
}
