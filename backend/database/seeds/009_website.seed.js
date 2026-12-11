import {
    ensureSeedRow,
    seedNamedRows,
} from '../seed.helpers.js';

const PAGES = [
    ['home', 'Home'],
    ['about', 'About Us'],
    ['properties', 'Properties'],
    ['services', 'Construction Services'],
    ['projects', 'Projects'],
    ['blog', 'Blog'],
    ['contact', 'Contact Us'],
    ['faqs', 'Frequently Asked Questions'],
    ['privacy-policy', 'Privacy Policy'],
    ['terms-and-conditions', 'Terms and Conditions'],
    ['cookie-policy', 'Cookie Policy'],
];

export async function up(connection) {
    const pages = new Map();

    for (const [slug, title] of PAGES) {
        const page = await ensureSeedRow(
            connection,
            'pages',
            { slug },
            {
                title,
                page_type: 'standard',
                status: 'draft',
            },
        );

        pages.set(slug, page);
    }

    const menus = [
        {
            code: 'header',
            name: 'Main Navigation',
            items: [
                'home',
                'properties',
                'services',
                'projects',
                'about',
                'blog',
                'contact',
            ],
        },
        {
            code: 'footer',
            name: 'Footer Navigation',
            items: [
                'about',
                'contact',
                'faqs',
                'privacy-policy',
                'terms-and-conditions',
                'cookie-policy',
            ],
        },
    ];

    for (const definition of menus) {
        const menu = await ensureSeedRow(
            connection,
            'navigation_menus',
            { code: definition.code },
            {
                name: definition.name,
                is_active: 0,
            },
        );

        for (
            const [index, slug]
            of definition.items.entries()
        ) {
            const page = pages.get(slug);

            await ensureSeedRow(
                connection,
                'navigation_items',
                {
                    menu_id: menu.id,
                    page_id: page.id,
                },
                {
                    label: page.title,
                    target_url: slug === 'home'
                        ? '/'
                        : `/${slug}`,
                    sort_order: index + 1,
                    is_active: 0,
                },
            );
        }
    }

    await seedNamedRows(
        connection,
        'blog_categories',
        [
            'Real Estate',
            'Property Investment',
            'Construction',
            'Architecture',
            'Interior Design',
            'Property Maintenance',
            'Company News',
        ],
    );

    await seedNamedRows(
        connection,
        'faq_categories',
        [
            'General',
            'Buying Property',
            'Renting Property',
            'Property Viewings',
            'Construction Services',
            'Project Management',
            'Payments',
            'Customer Accounts',
            'Documents and Contracts',
        ],
    );
}
