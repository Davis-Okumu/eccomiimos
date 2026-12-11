import { previewEnabled } from './home.data.js';

const photo = (id, width = 1600) =>
    `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&q=82`;

export const constructionImages = {
    hero: photo('photo-1503387762-592deb58ef4e'),
    residential: photo('photo-1600596542815-ffad4c1539a9'),
    commercial: photo('photo-1486406146926-c627a92ad1ab'),
    renovation: photo('photo-1600210492486-724fe5c67fb0'),
    management: photo('photo-1541888946425-d81bb19240f5'),
    architecture: photo('photo-1487958449943-2429e8be8625'),
    development: photo('photo-1504307651254-35680f356dfd'),
};

const definitions = [
    {
        slug: 'residential-construction',
        title: 'Residential Construction',
        category: 'Residential',
        icon: 'house',
        image: constructionImages.residential,
        summary:
            'Thoughtfully planned homes designed around everyday living and individual requirements.',
        description:
            'Explore a residential construction approach that brings together planning, material selection, coordinated execution and considered finishing.',
        scope: [
            'Residential building planning',
            'Site preparation coordination',
            'Structural construction',
            'Interior and exterior finishing',
            'Project handover coordination',
        ],
    },
    {
        slug: 'commercial-construction',
        title: 'Commercial Construction',
        category: 'Commercial',
        icon: 'building',
        image: constructionImages.commercial,
        summary:
            'Functional commercial spaces that respond to business and operational requirements.',
        description:
            'Commercial construction requires a clear understanding of the intended use, available resources, design requirements and project constraints.',
        scope: [
            'Commercial building planning',
            'Office and retail development',
            'Construction coordination',
            'Building services coordination',
            'Completion and handover',
        ],
    },
    {
        slug: 'renovations-and-remodelling',
        title: 'Renovations & Remodelling',
        category: 'Renovation',
        icon: 'hammer',
        image: constructionImages.renovation,
        summary:
            'Reimagine existing spaces through considered improvements and contemporary finishes.',
        description:
            'A renovation begins with understanding the existing building and identifying practical improvements that suit its condition and intended use.',
        scope: [
            'Existing property assessment',
            'Interior improvements',
            'Space reconfiguration',
            'Finishing and refurbishment',
            'Renovation coordination',
        ],
    },
    {
        slug: 'project-management',
        title: 'Project Management',
        category: 'Management',
        icon: 'clipboard',
        image: constructionImages.management,
        summary:
            'Structured coordination of project activities, timelines and communication.',
        description:
            'Project management brings together the people, information and resources required to move a construction project from planning to completion.',
        scope: [
            'Project scope coordination',
            'Scheduling and planning',
            'Progress monitoring',
            'Stakeholder communication',
            'Completion coordination',
        ],
    },
    {
        slug: 'architectural-planning',
        title: 'Architectural Planning',
        category: 'Planning',
        icon: 'ruler',
        image: constructionImages.architecture,
        summary:
            'A considered starting point for spaces that balance appearance and practical use.',
        description:
            'Early planning helps clarify project requirements before construction begins. Specialist design and statutory approvals must be handled by appropriately qualified professionals.',
        scope: [
            'Initial project consultation',
            'Requirements development',
            'Concept coordination',
            'Design professional coordination',
            'Planning documentation coordination',
        ],
    },
    {
        slug: 'property-development',
        title: 'Property Development',
        category: 'Development',
        icon: 'land',
        image: constructionImages.development,
        summary:
            'Explore development possibilities through coordinated planning and construction.',
        description:
            'Property development brings together site considerations, intended use, feasibility and construction planning.',
        scope: [
            'Development requirements',
            'Site assessment coordination',
            'Feasibility coordination',
            'Construction planning',
            'Project delivery coordination',
        ],
    },
];

export const constructionServices = previewEnabled
    ? definitions.map((service, index) => ({
        ...service,
        id: `demo-service-${index + 1}`,
        isDemo: true,
    }))
    : [];

export const constructionProcess = [
    {
        number: '01',
        title: 'Discover',
        description:
            'Understand your vision, requirements, location and available resources.',
    },
    {
        number: '02',
        title: 'Plan',
        description:
            'Define the proposed scope, design requirements and project approach.',
    },
    {
        number: '03',
        title: 'Build',
        description:
            'Coordinate the agreed construction activities and monitor progress.',
    },
    {
        number: '04',
        title: 'Deliver',
        description:
            'Review the completed scope and coordinate project handover.',
    },
];

export function findService(slug) {
    return constructionServices.find(
        service => service.slug === slug,
    );
}

export function findRelatedServices(service, limit = 3) {
    return constructionServices
        .filter(item => item.id !== service.id)
        .slice(0, limit);
}
