import {
    createAdminServicesRouter,
    createPublicServicesRouter,
} from '../modules/services/service.routes.js';

import {
    createAdminConstructionRouter,
    createPublicConstructionRouter,
    createClientConstructionRouter,
} from '../modules/construction/construction.routes.js';

import {
    createAdminProjectsRouter,
    createPublicProjectsRouter,
    createClientProjectsRouter,
} from '../modules/projects/project.routes.js';

import {
    createAdminMilestonesRouter,
    createClientMilestonesRouter,
} from '../modules/milestones/milestone.routes.js';

export function createConstructionModuleRegistrations() {
    return {
        admin: [
            {
                name: 'services',
                router: createAdminServicesRouter(),
            },
            {
                name: 'construction',
                router: createAdminConstructionRouter(),
            },
            {
                name: 'projects',
                router: createAdminProjectsRouter(),
            },
            {
                name: 'milestones',
                router: createAdminMilestonesRouter(),
            },
        ],
        public: [
            {
                name: 'services',
                router: createPublicServicesRouter(),
            },
            {
                name: 'construction',
                router: createPublicConstructionRouter(),
            },
            {
                name: 'projects',
                router: createPublicProjectsRouter(),
            },
        ],
        client: [
            {
                name: 'construction',
                router: createClientConstructionRouter(),
            },
            {
                name: 'projects',
                router: createClientProjectsRouter(),
            },
            {
                name: 'milestones',
                router: createClientMilestonesRouter(),
            },
        ],
    };
}
