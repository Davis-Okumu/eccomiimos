import {
    ensureSeedRow,
    seedCodeRows,
} from '../seed.helpers.js';

export async function up(connection) {
    const methods = [
        ['mpesa', 'M-Pesa', 'mpesa'],
        ['bank_transfer', 'Bank Transfer', null],
        ['cash', 'Cash', null],
        ['cheque', 'Cheque', null],
        ['card', 'Card Payment', null],
    ];

    for (const [code, name, provider] of methods) {
        await ensureSeedRow(
            connection,
            'payment_methods',
            { code },
            {
                name,
                provider,
                is_active: 0,
                requires_verification: 1,
            },
        );
    }

    await seedCodeRows(
        connection,
        'expense_categories',
        [
            'materials',
            'labour',
            'equipment',
            'transport',
            'professional_fees',
            'permits',
            'utilities',
            'marketing',
            'office',
            'insurance',
            'maintenance',
            'subcontractors',
            'other',
        ],
    );
}
