export const crmPaths = Object.freeze({
    '/customers': 'customers',
    '/leads': 'leads',
    '/enquiries': 'enquiries',
    '/appointments': 'appointments',
    '/quotations': 'quotations',
});

export const crmModules = {
    customers: {
        title: 'Customers',
        singular: 'Customer',
        description: 'Manage customer profiles and relationship history.',
        statuses: ['active', 'inactive', 'archived'],
        fields: [
            { name: 'title', label: 'Full name', required: true },
            { name: 'email', label: 'Email address', type: 'email' },
            { name: 'phone', label: 'Phone number', type: 'tel' },
            { name: 'company', label: 'Company' },
            { name: 'location', label: 'Location' },
            { name: 'notes', label: 'Internal notes', type: 'textarea' },
        ],
    },
    leads: {
        title: 'Sales leads',
        singular: 'Lead',
        description: 'Track prospective customers and business opportunities.',
        statuses: ['new', 'contacted', 'qualified', 'converted', 'lost'],
        fields: [
            { name: 'title', label: 'Lead name', required: true },
            { name: 'email', label: 'Email address', type: 'email' },
            { name: 'phone', label: 'Phone number', type: 'tel' },
            { name: 'source', label: 'Lead source', options: [
                'Website', 'Referral', 'Telephone', 'Walk-in', 'Other',
            ] },
            { name: 'interest', label: 'Area of interest', options: [
                'Property purchase', 'Construction', 'Consultation', 'Other',
            ] },
            { name: 'budget', label: 'Estimated budget (KES)', type: 'number' },
            { name: 'notes', label: 'Internal notes', type: 'textarea' },
        ],
    },
    enquiries: {
        title: 'Customer enquiries',
        singular: 'Enquiry',
        description: 'Review incoming enquiries and coordinate follow-up.',
        statuses: ['new', 'reviewing', 'responded', 'resolved', 'closed'],
        fields: [
            { name: 'title', label: 'Subject', required: true },
            { name: 'customerId', label: 'Customer', type: 'customer', required: true },
            { name: 'category', label: 'Enquiry category', options: [
                'Property', 'Construction', 'General', 'Support',
            ] },
            { name: 'priority', label: 'Priority', options: [
                'Normal', 'High', 'Urgent',
            ] },
            { name: 'message', label: 'Enquiry message', type: 'textarea', required: true },
            { name: 'assignedTo', label: 'Assigned team member' },
            { name: 'notes', label: 'Internal notes', type: 'textarea' },
        ],
    },
    appointments: {
        title: 'Appointments',
        singular: 'Appointment',
        description: 'Coordinate property viewings and customer consultations.',
        statuses: ['pending', 'confirmed', 'completed', 'cancelled', 'no-show'],
        fields: [
            { name: 'title', label: 'Appointment title', required: true },
            { name: 'customerId', label: 'Customer', type: 'customer', required: true },
            { name: 'category', label: 'Appointment type', options: [
                'Property viewing', 'Construction consultation',
                'Office meeting', 'Site visit', 'Online meeting',
            ] },
            { name: 'date', label: 'Appointment date', type: 'date', required: true },
            { name: 'time', label: 'Start time (EAT)', type: 'time', required: true },
            { name: 'duration', label: 'Duration (minutes)', type: 'number', required: true },
            { name: 'location', label: 'Meeting location', required: true },
            { name: 'assignedTo', label: 'Assigned team member' },
            { name: 'notes', label: 'Appointment notes', type: 'textarea' },
        ],
    },
    quotations: {
        title: 'Quotations',
        singular: 'Quotation',
        description: 'Prepare and manage illustrative customer quotations.',
        statuses: ['draft', 'prepared', 'accepted', 'declined', 'expired', 'cancelled'],
        fields: [
            { name: 'title', label: 'Quotation title', required: true },
            { name: 'customerId', label: 'Customer', type: 'customer', required: true },
            { name: 'issueDate', label: 'Issue date', type: 'date', required: true },
            { name: 'validUntil', label: 'Valid until', type: 'date', required: true },
            { name: 'notes', label: 'Terms and notes', type: 'textarea' },
        ],
    },
};