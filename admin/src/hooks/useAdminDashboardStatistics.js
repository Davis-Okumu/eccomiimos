import { usePropertyPreview } from './usePropertyPreview.js';

import { useConstructionPreview } from
    './useConstructionPreview.js';

import { useCrmPreview } from './useCrmPreview.js';

import { useAdministrationPreview } from
    './useAdministrationPreview.js';

function asArray(value) {
    return Array.isArray(value) ? value : [];
}

export function useAdminDashboardStatistics() {
    const property = usePropertyPreview();
    const construction = useConstructionPreview();
    const crm = useCrmPreview();
    const administration = useAdministrationPreview();

    const properties = asArray(property.properties);

    const projects = asArray(
        construction.records?.projects,
    );

    const services = asArray(
        construction.records?.services,
    );

    const customers = asArray(
        crm.records?.customers,
    );

    const leads = asArray(
        crm.records?.leads,
    );

    const enquiries = asArray(
        crm.records?.enquiries,
    );

    const appointments = asArray(
        crm.records?.appointments,
    );

    const quotations = asArray(
        crm.records?.quotations,
    );

    const administrators = asArray(
        administration.state?.administrators,
    );

    return {
        enabled: Boolean(
            property.enabled &&
            construction.enabled &&
            crm.enabled &&
            administration.enabled
        ),

        properties: properties.length,

        publishedProperties: properties.filter(
            item => item.status === 'published',
        ).length,

        projects: projects.length,

        ongoingProjects: projects.filter(
            item => item.status === 'ongoing',
        ).length,

        services: services.length,

        customers: customers.length,

        activeLeads: leads.filter(
            item => ['new', 'contacted', 'qualified'].includes(
                item.status,
            ),
        ).length,

        openEnquiries: enquiries.filter(
            item => ['new', 'reviewing', 'responded'].includes(
                item.status,
            ),
        ).length,

        pendingAppointments: appointments.filter(
            item => ['pending', 'confirmed'].includes(
                item.status,
            ),
        ).length,

        quotations: quotations.length,

        administrators: administrators.length,

        media: asArray(property.media).length,
    };
}