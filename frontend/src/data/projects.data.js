import { previewEnabled } from './home.data.js';

const photo = id =>
    `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1600&q=82`;

const definitions = [
    {
        slug: 'demo-contemporary-residence',
        title: 'Contemporary Residence',
        category: 'Residential',
        location: 'Nairobi',
        status: 'completed',
        progress: 100,
        image: photo('photo-1600596542815-ffad4c1539a9'),
        description:
            'An illustrative residential portfolio entry showcasing contemporary architecture and generous living spaces.',
        scope: [
            'Residential construction',
            'Interior finishing',
            'External works',
        ],
    },
    {
        slug: 'demo-commercial-development',
        title: 'Commercial Development',
        category: 'Commercial',
        location: 'Nairobi',
        status: 'ongoing',
        progress: 65,
        image: photo('photo-1486406146926-c627a92ad1ab'),
        description:
            'An illustrative commercial development demonstrating how project information and construction progress can be presented.',
        scope: [
            'Commercial construction',
            'Project coordination',
            'Building services',
        ],
    },
    {
        slug: 'demo-garden-residence',
        title: 'Garden Residence',
        category: 'Residential',
        location: 'Kiambu',
        status: 'completed',
        progress: 100,
        image: photo('photo-1600607687920-4e2a09cf159d'),
        description:
            'An illustrative residential concept centred on natural light, contemporary finishes and indoor-outdoor living.',
        scope: [
            'Residential construction',
            'Interior finishing',
            'Landscape coordination',
        ],
    },
    {
        slug: 'demo-interior-transformation',
        title: 'Interior Transformation',
        category: 'Renovation',
        location: 'Nairobi',
        status: 'completed',
        progress: 100,
        image: photo('photo-1600210492486-724fe5c67fb0'),
        description:
            'An illustrative renovation portfolio entry presenting a refined contemporary interior.',
        scope: [
            'Interior renovation',
            'Finishing',
            'Space planning',
        ],
    },
    {
        slug: 'demo-mixed-use-development',
        title: 'Mixed-use Development',
        category: 'Development',
        location: 'Kiambu',
        status: 'planned',
        progress: 0,
        image: photo('photo-1487958449943-2429e8be8625'),
        description:
            'An illustrative development concept showing how future projects may be presented in the portfolio.',
        scope: [
            'Development planning',
            'Concept coordination',
            'Feasibility assessment',
        ],
    },
    {
        slug: 'demo-residential-development',
        title: 'Residential Development',
        category: 'Residential',
        location: 'Nairobi',
        status: 'ongoing',
        progress: 40,
        image: photo('photo-1541888946425-d81bb19240f5'),
        description:
            'An illustrative construction-stage project used to demonstrate the project progress interface.',
        scope: [
            'Site works',
            'Structural construction',
            'Project management',
        ],
    },
];

export const projects = previewEnabled
    ? definitions.map((project, index) => ({
        ...project,
        id: `demo-project-${index + 1}`,
        reference: `DEMO-PROJECT-${index + 1}`,
        gallery: [project.image],
        isDemo: true,
    }))
    : [];

export const projectStatuses = {
    completed: 'Completed',
    ongoing: 'In progress',
    planned: 'Planned',
};

export function findProject(slug) {
    return projects.find(project => project.slug === slug);
}

export function findRelatedProjects(project, limit = 3) {
    return projects
        .filter(item => item.id !== project.id)
        .sort((a, b) =>
            Number(b.category === project.category) -
            Number(a.category === project.category),
        )
        .slice(0, limit);
}
