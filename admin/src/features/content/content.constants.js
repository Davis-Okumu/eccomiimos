export const contentPaths = Object.freeze({
    '/blog': 'articles',
    '/blog-categories': 'categories',
    '/pages': 'pages',
    '/homepage': 'homepage',
    '/testimonials': 'testimonials',
    '/faqs': 'faqs',
});

const title = {
    name: 'title',
    label: 'Title',
    required: true,
    maxLength: 200,
};

const slug = {
    name: 'slug',
    label: 'URL slug',
    required: true,
    maxLength: 180,
};

const seoFields = [
    {
        name: 'metaTitle',
        label: 'SEO meta title',
        maxLength: 70,
    },
    {
        name: 'metaDescription',
        label: 'SEO meta description',
        type: 'textarea',
        maxLength: 170,
    },
];

const media = {
    name: 'mediaId',
    label: 'Featured image',
    type: 'media',
};

const order = {
    name: 'sortOrder',
    label: 'Display order',
    type: 'number',
    min: 0,
    max: 9999,
};

export const contentModules = {
    articles: {
        title: 'Blog articles',
        singular: 'Article',
        description: 'Manage editorial content, property insights and company updates.',
        statuses: ['draft', 'published', 'archived'],
        fields: [
            title,
            slug,
            {
                name: 'categoryId',
                label: 'Category',
                type: 'category',
                required: true,
            },
            {
                name: 'author',
                label: 'Author display name',
                required: true,
                maxLength: 120,
            },
            {
                name: 'excerpt',
                label: 'Article summary',
                type: 'textarea',
                maxLength: 500,
                required: true,
            },
            {
                name: 'body',
                label: 'Article content',
                type: 'textarea',
                rows: 12,
                maxLength: 50000,
                required: true,
            },
            media,
            ...seoFields,
        ],
    },

    categories: {
        title: 'Blog categories',
        singular: 'Category',
        description: 'Organize articles into clear editorial topics.',
        statuses: ['active', 'inactive'],
        fields: [
            title,
            slug,
            {
                name: 'description',
                label: 'Description',
                type: 'textarea',
                maxLength: 1000,
            },
            order,
        ],
    },

    pages: {
        title: 'Website pages',
        singular: 'Page',
        description: 'Maintain public-facing company information and landing pages.',
        statuses: ['draft', 'published', 'archived'],
        fields: [
            title,
            slug,
            {
                name: 'excerpt',
                label: 'Page introduction',
                type: 'textarea',
                maxLength: 1000,
            },
            {
                name: 'body',
                label: 'Page content',
                type: 'textarea',
                rows: 12,
                maxLength: 50000,
                required: true,
            },
            media,
            ...seoFields,
        ],
    },

    homepage: {
        title: 'Homepage sections',
        singular: 'Section',
        description: 'Manage homepage messaging, hero banners and promotional sections.',
        statuses: ['draft', 'published', 'archived'],
        fields: [
            title,
            {
                name: 'sectionType',
                label: 'Section type',
                options: [
                    'Hero',
                    'Introduction',
                    'Featured properties',
                    'Construction services',
                    'Call to action',
                    'Company statistics',
                    'Custom section',
                ],
                required: true,
            },
            {
                name: 'eyebrow',
                label: 'Small introductory heading',
                maxLength: 100,
            },
            {
                name: 'body',
                label: 'Section content',
                type: 'textarea',
                maxLength: 5000,
                required: true,
            },
            media,
            {
                name: 'buttonLabel',
                label: 'Call-to-action label',
                maxLength: 80,
            },
            {
                name: 'buttonUrl',
                label: 'Call-to-action destination',
                maxLength: 2048,
            },
            order,
        ],
    },

    testimonials: {
        title: 'Testimonials',
        singular: 'Testimonial',
        description: 'Review and organize customer feedback before publication.',
        statuses: ['pending', 'published', 'rejected', 'archived'],
        fields: [
            {
                name: 'title',
                label: 'Customer display name',
                required: true,
                maxLength: 120,
            },
            {
                name: 'role',
                label: 'Customer description',
                maxLength: 120,
            },
            {
                name: 'body',
                label: 'Testimonial',
                type: 'textarea',
                maxLength: 3000,
                required: true,
            },
            {
                name: 'rating',
                label: 'Rating',
                type: 'number',
                min: 1,
                max: 5,
                required: true,
            },
            {
                name: 'consent',
                label: 'Publication consent recorded',
                type: 'checkbox',
            },
            media,
            order,
        ],
    },

    faqs: {
        title: 'Frequently asked questions',
        singular: 'FAQ',
        description: 'Maintain helpful answers about properties and construction services.',
        statuses: ['draft', 'published', 'archived'],
        fields: [
            {
                ...title,
                label: 'Question',
            },
            {
                name: 'category',
                label: 'FAQ category',
                required: true,
                options: [
                    'General',
                    'Property purchases',
                    'Construction',
                    'Payments',
                    'Appointments',
                    'Documentation',
                ],
            },
            {
                name: 'body',
                label: 'Answer',
                type: 'textarea',
                rows: 6,
                maxLength: 10000,
                required: true,
            },
            order,
        ],
    },
};

export const contentTransitions = {
    draft: ['published', 'archived'],
    published: ['draft', 'archived'],
    archived: ['draft'],
    pending: ['published', 'rejected'],
    rejected: ['pending'],
    active: ['inactive'],
    inactive: ['active'],
};