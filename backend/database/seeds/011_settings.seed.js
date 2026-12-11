import {
    ensureSeedRow,
} from '../seed.helpers.js';

const SETTINGS = [
    ['business.name', 'business', 'Eccomiimos', 1],
    ['business.country', 'business', 'KE', 1],
    ['business.currency', 'business', 'KES', 1],
    ['business.timezone', 'business', 'Africa/Nairobi', 1],
    ['business.locale', 'business', 'en-KE', 1],

    ['business.email', 'business', null, 1],
    ['business.phone', 'business', null, 1],
    ['business.address', 'business', null, 1],

    ['website.title', 'website', 'Eccomiimos', 1],
    ['website.tagline', 'website', null, 1],
    ['website.maintenance_mode', 'website', false, 1],

    ['website.social_links', 'website', {}, 1],

    ['branding.primary_color', 'branding', '#172C26', 1],
    ['branding.accent_color', 'branding', '#B89B72', 1],
    ['branding.background_color', 'branding', '#F5F2EC', 1],

    ['properties.page_size', 'properties', 12, 1],
    ['properties.show_exact_location', 'properties', false, 1],

    ['appointments.require_confirmation', 'appointments', true, 0],

    ['communications.marketing_enabled', 'communications', false, 0],

    ['features.client_portal', 'features', false, 1],
    ['features.online_payments', 'features', false, 1],
    ['features.newsletter', 'features', false, 1],
    ['features.property_alerts', 'features', false, 1],
];

export async function up(connection) {
    for (
        const [key, group, value, isPublic]
        of SETTINGS
    ) {
        const valueType = value === null
            ? 'string'
            : Array.isArray(value)
                ? 'array'
                : typeof value;

        await ensureSeedRow(
            connection,
            'settings',
            { setting_key: key },
            {
                setting_group: group,
                value_json: JSON.stringify(value),
                value_type: valueType,
                is_public: isPublic,
                is_editable: 1,
            },
        );
    }
}
