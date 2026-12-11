import {
    seedCodeRows,
} from '../seed.helpers.js';

export async function up(connection) {
    await seedCodeRows(
        connection,
        'lead_sources',
        [
            'website',
            'referral',
            'walk_in',
            'phone',
            'email',
            'whatsapp',
            'social_media',
            'property_portal',
            'advertisement',
            'existing_customer',
            'other',
        ],
    );
}
