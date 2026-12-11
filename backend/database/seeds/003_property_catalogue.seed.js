import {
    ensureSeedRow,
    seedNamedRows,
    slug,
} from '../seed.helpers.js';

const TYPES = {
    Residential: [
        'Apartment',
        'Maisonette',
        'Townhouse',
        'Bungalow',
        'Villa',
        'Studio',
        'Penthouse',
    ],
    Commercial: [
        'Office',
        'Retail Space',
        'Shopping Centre',
        'Warehouse',
        'Industrial Property',
    ],
    Land: [
        'Residential Plot',
        'Commercial Plot',
        'Agricultural Land',
        'Industrial Land',
    ],
    'Mixed Use': [],
};

const AMENITIES = {
    Security: [
        'CCTV',
        'Security Guard',
        'Controlled Access',
        'Electric Fence',
    ],
    Utilities: [
        'Water Supply',
        'Borehole',
        'Backup Generator',
        'Solar Power',
        'Internet Connectivity',
    ],
    Recreation: [
        'Swimming Pool',
        'Gym',
        'Garden',
        'Playground',
        'Clubhouse',
    ],
    Accessibility: [
        'Elevator',
        'Wheelchair Access',
        'Parking',
        'Visitor Parking',
    ],
    Interior: [
        'Balcony',
        'Fitted Kitchen',
        'Built-in Wardrobes',
        'Laundry Area',
        'Storage Room',
    ],
};

export async function up(connection) {
    for (const [name, children] of Object.entries(TYPES)) {
        const parent = await ensureSeedRow(
            connection,
            'property_types',
            { slug: slug(name) },
            { name },
        );

        await seedNamedRows(
            connection,
            'property_types',
            children,
            { parent_id: parent.id },
        );
    }

    for (
        const [name, amenities]
        of Object.entries(AMENITIES)
    ) {
        const category = await ensureSeedRow(
            connection,
            'amenity_categories',
            { slug: slug(name) },
            { name },
        );

        await seedNamedRows(
            connection,
            'amenities',
            amenities,
            { category_id: category.id },
        );
    }
}
