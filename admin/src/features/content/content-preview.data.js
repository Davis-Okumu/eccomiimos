export const initialContentRecords = {
    categories: [
        {
            id: 'preview-blog-category-1',
            title: 'Property insights',
            slug: 'property-insights',
            description: 'Property ownership and real estate information.',
            sortOrder: 1,
            status: 'active',
        },
        {
            id: 'preview-blog-category-2',
            title: 'Construction guides',
            slug: 'construction-guides',
            description: 'Planning and managing construction projects.',
            sortOrder: 2,
            status: 'active',
        },
    ],

    articles: [
        {
            id: 'preview-article-1',
            title: 'Preparing for your first property purchase',
            slug: 'preparing-for-your-first-property-purchase',
            categoryId: 'preview-blog-category-1',
            author: 'ECCOMIIMOS Editorial',
            excerpt: 'Important considerations before purchasing a property.',
            body: 'Start by identifying your requirements, reviewing available documentation and arranging a professional property assessment.\n\nThis article is illustrative preview content.',
            mediaId: '',
            metaTitle: 'Preparing for a property purchase',
            metaDescription: 'Explore important considerations when preparing to purchase a property.',
            status: 'draft',
        },
    ],

    pages: [
        {
            id: 'preview-page-1',
            title: 'About ECCOMIIMOS',
            slug: 'about',
            excerpt: 'Real estate and construction services.',
            body: 'ECCOMIIMOS connects property requirements with construction solutions.\n\nThis is illustrative website content awaiting final approval.',
            mediaId: '',
            metaTitle: 'About ECCOMIIMOS',
            metaDescription: 'Learn about ECCOMIIMOS property and construction services.',
            status: 'draft',
        },
    ],

    homepage: [
        {
            id: 'preview-homepage-1',
            title: 'Building spaces. Creating possibilities.',
            sectionType: 'Hero',
            eyebrow: 'Real estate and construction',
            body: 'Discover property opportunities and construction solutions tailored to your requirements.',
            buttonLabel: 'Explore properties',
            buttonUrl: '/properties',
            mediaId: '',
            sortOrder: 1,
            status: 'draft',
        },
    ],

    testimonials: [
        {
            id: 'preview-testimonial-1',
            title: 'Illustrative customer',
            role: 'Demonstration record',
            body: 'This sample demonstrates how customer feedback will appear in the administration workspace.',
            rating: 5,
            consent: false,
            mediaId: '',
            sortOrder: 1,
            status: 'pending',
        },
    ],

    faqs: [
        {
            id: 'preview-faq-1',
            title: 'How can I arrange a property viewing?',
            category: 'Appointments',
            body: 'Submit a viewing enquiry through the website. The team can then coordinate a suitable appointment.',
            sortOrder: 1,
            status: 'draft',
        },
        {
            id: 'preview-faq-2',
            title: 'Can I request a construction quotation?',
            category: 'Construction',
            body: 'Provide your project requirements through the construction enquiry form for an initial review.',
            sortOrder: 2,
            status: 'draft',
        },
    ],
};