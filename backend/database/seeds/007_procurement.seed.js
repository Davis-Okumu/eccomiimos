import {
    seedNamedRows,
} from '../seed.helpers.js';

export async function up(connection) {
    await seedNamedRows(
        connection,
        'material_categories',
        [
            'Cement and Concrete',
            'Aggregates',
            'Steel and Reinforcement',
            'Timber',
            'Masonry',
            'Roofing',
            'Plumbing',
            'Electrical',
            'Paint and Finishes',
            'Doors and Windows',
            'Tiles and Flooring',
            'Safety Equipment',
            'Tools and Equipment',
            'Other Materials',
        ],
    );
}
