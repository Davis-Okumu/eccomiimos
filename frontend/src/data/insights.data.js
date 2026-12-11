import { previewEnabled } from './home.data.js';

const photo = id =>
    `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1400&q=82`;

const definitions = [
    {
        slug: 'what-to-consider-before-buying-property',
        title: 'What to consider before buying property',
        category: 'Real Estate',
        image: photo('photo-1600596542815-ffad4c1539a9'),
        excerpt:
            'Important considerations when exploring a property purchase.',
        sections: [
            {
                title: 'Define your requirements',
                paragraphs: [
                    'Begin with the intended use of the property. Consider location, available space, accessibility and your longer-term requirements.',
                    'A clear list of priorities can help you compare different properties without relying solely on appearance.',
                ],
            },
            {
                title: 'Understand the full cost',
                paragraphs: [
                    'The advertised price is only one part of a property purchase. Professional fees, applicable taxes, maintenance and other costs may also need consideration.',
                ],
            },
            {
                title: 'Verify before committing',
                paragraphs: [
                    'Obtain independent professional assistance to verify ownership, documentation, boundaries and applicable restrictions before entering a binding agreement.',
                ],
            },
        ],
    },
    {
        slug: 'planning-a-residential-construction-project',
        title: 'Planning a residential construction project',
        category: 'Construction',
        image: photo('photo-1503387762-592deb58ef4e'),
        excerpt:
            'A practical introduction to preparing for a residential building project.',
        sections: [
            {
                title: 'Start with a project brief',
                paragraphs: [
                    'Describe the spaces you need, their intended use and the priorities that should guide the design.',
                    'Discuss your requirements with appropriately qualified design and construction professionals.',
                ],
            },
            {
                title: 'Establish a realistic scope',
                paragraphs: [
                    'A defined scope helps clarify expectations, proposed materials, responsibilities and estimated costs.',
                    'Confirm applicable planning, safety and building approval requirements before work begins.',
                ],
            },
            {
                title: 'Prepare for project coordination',
                paragraphs: [
                    'Agree on communication arrangements, progress reporting and how proposed changes will be reviewed.',
                ],
            },
        ],
    },
    {
        slug: 'designing-spaces-for-everyday-living',
        title: 'Designing spaces for everyday living',
        category: 'Architecture',
        image: photo('photo-1600210492486-724fe5c67fb0'),
        excerpt:
            'Exploring the relationship between thoughtful design and daily life.',
        sections: [
            {
                title: 'Design around everyday activities',
                paragraphs: [
                    'A useful space responds to the routines and needs of the people who occupy it.',
                    'Consider movement between rooms, storage requirements, privacy and flexibility.',
                ],
            },
            {
                title: 'Consider light and comfort',
                paragraphs: [
                    'Natural light, ventilation and suitable material choices can contribute to a comfortable environment.',
                ],
            },
            {
                title: 'Balance appearance and practicality',
                paragraphs: [
                    'A considered design balances visual preferences with durability, accessibility and maintenance requirements.',
                ],
            },
        ],
    },
    {
        slug: 'understanding-construction-project-progress',
        title: 'Understanding construction project progress',
        category: 'Construction',
        image: photo('photo-1541888946425-d81bb19240f5'),
        excerpt:
            'Why clear milestones and communication matter throughout a project.',
        sections: [
            {
                title: 'Define meaningful milestones',
                paragraphs: [
                    'Milestones provide reference points for reviewing the agreed project scope.',
                    'They should reflect the actual requirements of the project rather than a generic completion percentage.',
                ],
            },
            {
                title: 'Maintain clear records',
                paragraphs: [
                    'Progress reports, agreed changes and relevant professional inspections can help maintain a shared understanding of project status.',
                ],
            },
        ],
    },
    {
        slug: 'exploring-commercial-property',
        title: 'Exploring commercial property opportunities',
        category: 'Real Estate',
        image: photo('photo-1486406146926-c627a92ad1ab'),
        excerpt:
            'Considerations for evaluating commercial spaces.',
        sections: [
            {
                title: 'Consider the intended business use',
                paragraphs: [
                    'Assess whether the proposed location and building configuration are suitable for the intended activity.',
                    'Accessibility, utilities, operating requirements and applicable restrictions deserve careful consideration.',
                ],
            },
            {
                title: 'Review ongoing responsibilities',
                paragraphs: [
                    'Understand maintenance obligations, service costs and contractual responsibilities before making a commitment.',
                ],
            },
        ],
    },
    {
        slug: 'renovation-or-new-construction',
        title: 'Renovation or new construction?',
        category: 'Architecture',
        image: photo('photo-1600607687920-4e2a09cf159d'),
        excerpt:
            'Factors to discuss when deciding how to transform an existing property.',
        sections: [
            {
                title: 'Understand the existing building',
                paragraphs: [
                    'An appropriate professional assessment can help establish the condition and limitations of an existing building.',
                ],
            },
            {
                title: 'Compare the proposed outcomes',
                paragraphs: [
                    'Consider the required space, available budget, anticipated disruption and relevant approvals.',
                    'The appropriate approach depends on the specific property and project requirements.',
                ],
            },
        ],
    },
];

export const articles = previewEnabled
    ? definitions.map((article, index) => ({
        ...article,
        id: `demo-article-${index + 1}`,
        isDemo: true,
        author: 'ECCOMIIMOS Editorial Preview',
        readMinutes: Math.max(
            1,
            Math.ceil(
                article.sections
                    .flatMap(section => section.paragraphs)
                    .join(' ')
                    .split(/\s+/)
                    .length / 200,
            ),
        ),
    }))
    : [];

export function findArticle(slug) {
    return articles.find(article => article.slug === slug);
}

export function relatedArticles(article, limit = 3) {
    return articles
        .filter(item => item.id !== article.id)
        .sort((a, b) =>
            Number(b.category === article.category) -
            Number(a.category === article.category),
        )
        .slice(0, limit);
}
