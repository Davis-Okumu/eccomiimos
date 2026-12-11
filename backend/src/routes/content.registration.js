import {
    createAdminBlogRouter,
    createPublicBlogRouter,
} from '../modules/blog/blog.routes.js';

import {
    createAdminPagesRouter,
    createPublicPagesRouter,
} from '../modules/pages/page.routes.js';

import {
    createAdminFaqsRouter,
    createPublicFaqsRouter,
} from '../modules/faqs/faq.routes.js';

import {
    createAdminTestimonialsRouter,
    createPublicTestimonialsRouter,
} from '../modules/testimonials/testimonial.routes.js';

import {
    createAdminSettingsRouter,
    createPublicSettingsRouter,
} from '../modules/settings/settings.routes.js';

export function createContentInterfaceModules() {
    return {
        admin: [
            {
                name: 'blog',
                router: createAdminBlogRouter(),
            },
            {
                name: 'pages',
                router: createAdminPagesRouter(),
            },
            {
                name: 'faqs',
                router: createAdminFaqsRouter(),
            },
            {
                name: 'testimonials',
                router: createAdminTestimonialsRouter(),
            },
            {
                name: 'settings',
                router: createAdminSettingsRouter(),
            },
        ],

        public: [
            {
                name: 'blog',
                router: createPublicBlogRouter(),
            },
            {
                name: 'pages',
                router: createPublicPagesRouter(),
            },
            {
                name: 'faqs',
                router: createPublicFaqsRouter(),
            },
            {
                name: 'testimonials',
                router: createPublicTestimonialsRouter(),
            },
            {
                name: 'settings',
                router: createPublicSettingsRouter(),
            },
        ],

        client: [],
    };
}
