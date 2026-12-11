import {
    seedNamedRows,
} from '../seed.helpers.js';

export async function up(connection) {
    await seedNamedRows(
        connection,
        'service_categories',
        [
            'Residential Construction',
            'Commercial Construction',
            'Renovation and Remodeling',
            'Architectural Design',
            'Structural Engineering',
            'Project Management',
            'Interior Design',
            'Civil Works',
            'Landscaping',
            'Property Maintenance',
            'Quantity Surveying',
            'Site Assessment',
        ],
    );
}
