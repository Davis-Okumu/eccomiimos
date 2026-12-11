import {
    featuredProperties,
    previewEnabled,
} from './home.data.js';

const image = (id, width = 1400) =>
    `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&q=82`;

const additionalProperties = [
    {
        id: 'demo-004',
        slug: 'demo-parkview-apartment',
        title: 'The Parkview Apartment',
        location: 'Kilimani, Nairobi',
        type: 'apartment',
        label: 'Apartment',
        price: 8500000,
        currency: 'KES',
        bedrooms: 2,
        bathrooms: 2,
        area: 110,
        image: image('photo-1600210492486-724fe5c67fb0'),
        status: 'For Sale',
    },
    {
        id: 'demo-005',
        slug: 'demo-commercial-office',
        title: 'Contemporary Office Space',
        location: 'Westlands, Nairobi',
        type: 'commercial',
        label: 'Commercial',
        price: 35000000,
        currency: 'KES',
        bedrooms: null,
        bathrooms: 3,
        area: 280,
        image: image('photo-1486406146926-c627a92ad1ab'),
        status: 'For Sale',
    },
    {
        id: 'demo-006',
        slug: 'demo-development-plot',
        title: 'Prime Development Plot',
        location: 'Kiambu',
        type: 'land',
        label: 'Land',
        price: 6500000,
        currency: 'KES',
        bedrooms: null,
        bathrooms: null,
        area: 1012,
        image: image('photo-1500382017468-9049fed747ef'),
        status: 'For Sale',
    },
    {
        id: 'demo-007',
        slug: 'demo-modern-family-home',
        title: 'The Modern Family Home',
        location: 'Kiambu',
        type: 'house',
        label: 'House',
        price: 18500000,
        currency: 'KES',
        bedrooms: 4,
        bathrooms: 3,
        area: 240,
        image: image('photo-1600607687920-4e2a09cf159d'),
        status: 'For Sale',
    },
    {
        id: 'demo-008',
        slug: 'demo-city-residence',
        title: 'The City Residence',
        location: 'Lavington, Nairobi',
        type: 'apartment',
        label: 'Apartment',
        price: 16000000,
        currency: 'KES',
        bedrooms: 3,
        bathrooms: 3,
        area: 190,
        image: image('photo-1600607687939-ce8a6c25118c'),
        status: 'For Sale',
    },
];

const descriptions = {
    house:
        'An illustrative residential concept combining contemporary architecture, generous living spaces and considered finishes.',
    apartment:
        'An illustrative apartment concept designed around comfortable urban living and functional interior spaces.',
    commercial:
        'An illustrative commercial property concept with flexible spaces for professional and business requirements.',
    land:
        'An illustrative land listing representing potential future development opportunities.',
};

const amenities = {
    house: [
        'Private garden',
        'Parking',
        'Spacious living areas',
        'Natural lighting',
        'Outdoor living space',
    ],
    apartment: [
        'Parking',
        'Modern kitchen',
        'Balcony',
        'Natural lighting',
    ],
    commercial: [
        'Flexible floor plan',
        'Parking',
        'Reception area',
    ],
    land: [
        'Development potential',
        'Open landscape',
    ],
};

export const properties = previewEnabled
    ? [...featuredProperties, ...additionalProperties].map(
        (property, index) => ({
            ...property,
            isDemo: true,
            reference: `DEMO-${String(index + 1).padStart(4, '0')}`,
            description: descriptions[property.type],
            amenities: amenities[property.type] || [],
            gallery: [property.image],
            featured: index < 3,
        }),
    )
    : [];

export const propertyTypes = [
    { value: 'house', label: 'Residential homes' },
    { value: 'apartment', label: 'Apartments' },
    { value: 'commercial', label: 'Commercial spaces' },
    { value: 'land', label: 'Land & plots' },
];

export const propertyLocations = [
    'Karen',
    'Westlands',
    'Runda',
    'Kilimani',
    'Lavington',
    'Nairobi',
    'Kiambu',
];

export function findProperty(slug) {
    return properties.find(property => property.slug === slug);
}

export function findRelatedProperties(property, limit = 3) {
    return properties
        .filter(item => item.id !== property.id)
        .sort((a, b) =>
            Number(b.type === property.type) -
            Number(a.type === property.type),
        )
        .slice(0, limit);
}
