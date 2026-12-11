export const CONTENT_STATUS = Object.freeze({
    DRAFT: 'draft',
    UNDER_REVIEW: 'under_review',
    SCHEDULED: 'scheduled',
    PUBLISHED: 'published',
    UNPUBLISHED: 'unpublished',
    ARCHIVED: 'archived',
});

export const CONTENT_TYPE = Object.freeze({
    PAGE: 'page',
    BLOG_POST: 'blog_post',
    FAQ: 'faq',
    TESTIMONIAL: 'testimonial',
    ANNOUNCEMENT: 'announcement',
});

export const PAGE_TYPE = Object.freeze({
    HOME: 'home',
    ABOUT: 'about',
    CONTACT: 'contact',
    PRIVACY_POLICY: 'privacy_policy',
    TERMS: 'terms',
    CUSTOM: 'custom',
});

export const BLOG_CATEGORY = Object.freeze({
    REAL_ESTATE: 'real_estate',
    CONSTRUCTION: 'construction',
    PROPERTY_GUIDES: 'property_guides',
    MARKET_INSIGHTS: 'market_insights',
    COMPANY_NEWS: 'company_news',
    OTHER: 'other',
});

export const TESTIMONIAL_STATUS = Object.freeze({
    PENDING: 'pending',
    APPROVED: 'approved',
    REJECTED: 'rejected',
    PUBLISHED: 'published',
    ARCHIVED: 'archived',
});

export const FAQ_CATEGORY = Object.freeze({
    GENERAL: 'general',
    PROPERTY: 'property',
    CONSTRUCTION: 'construction',
    PAYMENTS: 'payments',
    CLIENT_PORTAL: 'client_portal',
});

export const CONTENT_VISIBILITY = Object.freeze({
    PUBLIC: 'public',
    PRIVATE: 'private',
    UNLISTED: 'unlisted',
});
