export const constructionModules = {
    services: {
        title: 'Construction services',
        singular: 'Service',
        description: 'Manage your construction service portfolio.',
        statuses: ['draft', 'published', 'archived'],
        fields: [
            { name: 'title', label: 'Service name', required: true },
            { name: 'categoryId', label: 'Category', type: 'category' },
            { name: 'description', label: 'Description', type: 'textarea', required: true },
            { name: 'scope', label: 'Scope of work', type: 'textarea' },
        ],
    },
    categories: {
        title: 'Service categories',
        singular: 'Category',
        description: 'Organize construction services into categories.',
        statuses: ['active', 'inactive'],
        fields: [
            { name: 'title', label: 'Category name', required: true },
            { name: 'description', label: 'Description', type: 'textarea' },
        ],
    },
    projects: {
        title: 'Construction projects',
        singular: 'Project',
        description: 'Manage your project portfolio and construction progress.',
        statuses: ['draft', 'planned', 'ongoing', 'completed', 'archived'],
        fields: [
            { name: 'title', label: 'Project name', required: true },
            { name: 'location', label: 'Location', required: true },
            { name: 'categoryId', label: 'Category', type: 'category' },
            { name: 'description', label: 'Project description', type: 'textarea', required: true },
            { name: 'scope', label: 'Scope of work', type: 'textarea' },
            { name: 'startDate', label: 'Start date', type: 'date' },
            { name: 'endDate', label: 'Completion date', type: 'date' },
            { name: 'progress', label: 'Progress (%)', type: 'number', min: 0, max: 100 },
        ],
    },
    milestones: {
        title: 'Project milestones',
        singular: 'Milestone',
        description: 'Track important stages and project deliverables.',
        statuses: ['pending', 'in-progress', 'completed', 'delayed'],
        fields: [
            { name: 'title', label: 'Milestone name', required: true },
            { name: 'projectId', label: 'Project', type: 'project', required: true },
            { name: 'description', label: 'Description', type: 'textarea' },
            { name: 'dueDate', label: 'Due date', type: 'date' },
            { name: 'progress', label: 'Progress (%)', type: 'number', min: 0, max: 100 },
        ],
    },
    requests: {
        title: 'Construction requests',
        singular: 'Request',
        description: 'Review construction enquiries and manage follow-up.',
        statuses: ['new', 'reviewing', 'contacted', 'quoted', 'closed'],
        fields: [
            { name: 'title', label: 'Requested project', required: true },
            { name: 'location', label: 'Proposed location' },
            { name: 'description', label: 'Requirements', type: 'textarea' },
            { name: 'budget', label: 'Estimated budget (KES)', type: 'number', min: 0 },
            { name: 'notes', label: 'Internal notes', type: 'textarea' },
        ],
    },
};

export const constructionPaths = {
    '/construction-services': 'services',
    '/service-categories': 'categories',
    '/projects': 'projects',
    '/project-milestones': 'milestones',
    '/construction-requests': 'requests',
};