import {
    createAdminLeadsRouter,
} from '../modules/leads/lead.routes.js';

import {
    createAdminEnquiriesRouter,
    createClientEnquiriesRouter,
    createPublicEnquiriesRouter,
} from '../modules/enquiries/enquiry.routes.js';

import {
    createAdminAppointmentsRouter,
    createClientAppointmentsRouter,
    createPublicAppointmentsRouter,
} from '../modules/appointments/appointment.routes.js';

import {
    createAdminQuotationsRouter,
    createClientQuotationsRouter,
} from '../modules/quotations/quotation.routes.js';

export function createCrmInterfaceModules() {
    return {
        admin: [
            {
                name: 'leads',
                router: createAdminLeadsRouter(),
            },
            {
                name: 'enquiries',
                router: createAdminEnquiriesRouter(),
            },
            {
                name: 'appointments',
                router: createAdminAppointmentsRouter(),
            },
            {
                name: 'quotations',
                router: createAdminQuotationsRouter(),
            },
        ],

        client: [
            {
                name: 'enquiries',
                router: createClientEnquiriesRouter(),
            },
            {
                name: 'appointments',
                router: createClientAppointmentsRouter(),
            },
            {
                name: 'quotations',
                router: createClientQuotationsRouter(),
            },
        ],

        public: [
            {
                name: 'enquiries',
                router: createPublicEnquiriesRouter(),
            },
            {
                name: 'appointments',
                router: createPublicAppointmentsRouter(),
            },
        ],
    };
}