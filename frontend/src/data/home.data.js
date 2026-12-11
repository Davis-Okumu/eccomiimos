import { appConfig } from '../config/app.config.js';

const image = (id, width = 1200) =>
    `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&q=82`;

export const previewEnabled = appConfig.useMockData;

export const homeImages = {
    hero: image('photo-1600596542815-ffad4c1539a9', 2400),
    about: image('photo-1600607687939-ce8a6c25118c'),
    construction: image('photo-1504307651254-35680f356dfd'),
};

export const propertyCategories = [
    {
        title: 'Residential Homes',
        type: 'house',
        image: image('photo-1600585154340-be6161a56a0c'),
        description: 'Spaces designed for everyday living.',
    },
    {
        title: 'Apartments',
        type: 'apartment',
        image: image('photo-1600607687920-4e2a09cf159d'),
        description: 'Contemporary urban living.',
    },
    {
        title: 'Commercial Spaces',
        type: 'commercial',
        image: image('photo-1486406146926-c627a92ad1ab'),
        description: 'Places where businesses can grow.',
    },
    {
        title: 'Land & Plots',
        type: 'land',
        image: image('photo-1500382017468-9049fed747ef'),
        description: 'A foundation for future possibilities.',
    },
];

export const featuredProperties = previewEnabled ? [
    {
        id: 'demo-001',
        slug: 'demo-contemporary-residence',
        title: 'The Contemporary Residence',
        location: 'Karen, Nairobi',
        type: 'house',
        label: 'House',
        price: 28500000,
        currency: 'KES',
        bedrooms: 4,
        bathrooms: 4,
        area: 320,
        image: image('photo-1600585154340-be6161a56a0c'),
        status: 'For Sale',
        isDemo: true,
    },
    {
        id: 'demo-002',
        slug: 'demo-urban-apartment',
        title: 'The Urban Apartment',
        location: 'Westlands, Nairobi',
        type: 'apartment',
        label: 'Apartment',
        price: 12500000,
        currency: 'KES',
        bedrooms: 3,
        bathrooms: 2,
        area: 165,
        image: image('photo-1600607687939-ce8a6c25118c'),
        status: 'For Sale',
        isDemo: true,
    },
    {
        id: 'demo-003',
        slug: 'demo-garden-villa',
        title: 'The Garden Villa',
        location: 'Runda, Nairobi',
        type: 'house',
        label: 'Villa',
        price: 42000000,
        currency: 'KES',
        bedrooms: 5,
        bathrooms: 5,
        area: 480,
        image: image('photo-1600596542815-ffad4c1539a9'),
        status: 'For Sale',
        isDemo: true,
    },
] : [];

export const constructionServices = [
    {
        title: 'Residential Construction',
        slug: 'residential-construction',
        icon: 'house',
        description:
            'Thoughtfully planned homes built around your lifestyle and requirements.',
    },
    {
        title: 'Commercial Construction',
        slug: 'commercial-construction',
        icon: 'building',
        description:
            'Functional spaces designed to support business and commercial needs.',
    },
    {
        title: 'Renovations & Remodeling',
        slug: 'renovations',
        icon: 'hammer',
        description:
            'Transform existing spaces through considered design and construction.',
    },
    {
        title: 'Project Management',
        slug: 'project-management',
        icon: 'clipboard',
        description:
            'Coordinated planning and oversight throughout the construction process.',
    },
    {
        title: 'Architectural Planning',
        slug: 'architectural-planning',
        icon: 'design',
        description:
            'Develop practical design concepts that respond to your project vision.',
    },
    {
        title: 'Property Development',
        slug: 'property-development',
        icon: 'development',
        description:
            'Explore the possibilities of land and property development.',
    },
];

export const projectPreviews = previewEnabled ? [
    {
        slug: 'demo-residential-project',
        title: 'Contemporary Residential Concept',
        category: 'Residential',
        image: image('photo-1600607687920-4e2a09cf159d'),
    },
    {
        slug: 'demo-commercial-project',
        title: 'Modern Commercial Concept',
        category: 'Commercial',
        image: image('photo-1486406146926-c627a92ad1ab'),
    },
    {
        slug: 'demo-interior-project',
        title: 'Refined Interior Concept',
        category: 'Renovation',
        image: image('photo-1600210492486-724fe5c67fb0'),
    },
] : [];

export const insightPreviews = previewEnabled ? [
    {
        slug: 'demo-buying-property',
        title: 'What to consider when buying property',
        category: 'Real Estate',
        image: image('photo-1560518883-ce09059eeffa'),
        description:
            'Key considerations when evaluating your next property purchase.',
    },
    {
        slug: 'demo-planning-construction',
        title: 'Planning your construction project',
        category: 'Construction',
        image: image('photo-1504307651254-35680f356dfd'),
        description:
            'Understanding the early stages of a construction project.',
    },
    {
        slug: 'demo-modern-living',
        title: 'Designing spaces for modern living',
        category: 'Architecture',
        image: image('photo-1600210492486-724fe5c67fb0'),
        description:
            'Exploring the relationship between function and design.',
    },
] : [];
