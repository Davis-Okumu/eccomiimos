export const queryKeys = Object.freeze({
    public: {
        properties: filters => [
            'public', 'properties', filters ?? {},
        ],

        property: slug => [
            'public', 'property', slug,
        ],

        services: () => [
            'public', 'construction-services',
        ],

        service: slug => [
            'public', 'construction-service', slug,
        ],

        projects: filters => [
            'public', 'projects', filters ?? {},
        ],

        project: slug => [
            'public', 'project', slug,
        ],

        articles: filters => [
            'public', 'articles', filters ?? {},
        ],

        article: slug => [
            'public', 'article', slug,
        ],

        page: slug => [
            'public', 'page', slug,
        ],

        faqs: () => [
            'public', 'faqs',
        ],

        settings: () => [
            'public', 'settings',
        ],
    },

    customer: {
        root: () => ['customer'],

        profile: accountId => [
            'customer', accountId, 'profile',
        ],

        resource: (accountId, resource, filters) => [
            'customer', accountId, resource, filters ?? {},
        ],
    },
});
