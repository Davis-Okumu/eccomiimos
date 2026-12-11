import {
    ensureSeedRow,
    slug,
} from '../seed.helpers.js';

const COUNTIES = [
    'Mombasa',
    'Kwale',
    'Kilifi',
    'Tana River',
    'Lamu',
    'Taita Taveta',
    'Garissa',
    'Wajir',
    'Mandera',
    'Marsabit',
    'Isiolo',
    'Meru',
    'Tharaka Nithi',
    'Embu',
    'Kitui',
    'Machakos',
    'Makueni',
    'Nyandarua',
    'Nyeri',
    'Kirinyaga',
    "Murang'a",
    'Kiambu',
    'Turkana',
    'West Pokot',
    'Samburu',
    'Trans Nzoia',
    'Uasin Gishu',
    'Elgeyo Marakwet',
    'Nandi',
    'Baringo',
    'Laikipia',
    'Nakuru',
    'Narok',
    'Kajiado',
    'Kericho',
    'Bomet',
    'Kakamega',
    'Vihiga',
    'Bungoma',
    'Busia',
    'Siaya',
    'Kisumu',
    'Homa Bay',
    'Migori',
    'Kisii',
    'Nyamira',
    'Nairobi',
];

export async function up(connection) {
    const country = await ensureSeedRow(
        connection,
        'countries',
        { iso_code: 'KE' },
        {
            name: 'Kenya',
            currency: 'KES',
        },
    );

    for (const [index, name] of COUNTIES.entries()) {
        await ensureSeedRow(
            connection,
            'counties',
            {
                country_id: country.id,
                code: String(index + 1).padStart(3, '0'),
            },
            {
                name,
                slug: slug(name),
            },
        );
    }
}
