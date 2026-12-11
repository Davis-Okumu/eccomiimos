import {
    invalid,
} from '../enquiries/crm.shared.js';

const SCALE = 10000n;
const MAX_AMOUNT = 9999999999999999999n;

function scaled(value) {
    const [whole, fraction = ''] = value.split('.');

    return (
        BigInt(whole) * SCALE +
        BigInt(fraction.padEnd(4, '0'))
    );
}

function roundDivide(numerator, denominator) {
    return (
        numerator + denominator / 2n
    ) / denominator;
}

function format(value) {
    if (value < 0n || value > MAX_AMOUNT) {
        invalid('amount');
    }

    const whole = value / SCALE;

    const fraction = String(value % SCALE)
        .padStart(4, '0');

    return `${whole}.${fraction}`;
}

export function calculateQuotation(items) {
    let subtotal = 0n;
    let discountAmount = 0n;
    let taxAmount = 0n;
    let totalAmount = 0n;

    const calculatedItems = items.map((item, index) => {
        const quantity = scaled(item.quantity);
        const price = scaled(item.unitPrice);
        const discount = scaled(item.discountAmount);
        const rate = scaled(item.taxRate);

        const gross = roundDivide(
            quantity * price,
            SCALE,
        );

        if (discount > gross) {
            invalid(`items.${index}.discountAmount`);
        }

        const net = gross - discount;

        const tax = roundDivide(
            net * rate,
            100n * SCALE,
        );

        const total = net + tax;

        subtotal += gross;
        discountAmount += discount;
        taxAmount += tax;
        totalAmount += total;

        return {
            ...item,
            quantity: format(quantity),
            unitPrice: format(price),
            discountAmount: format(discount),
            taxRate: format(rate),
            taxAmount: format(tax),
            lineTotal: format(total),
            sortOrder: index,
        };
    });

    return {
        items: calculatedItems,
        subtotal: format(subtotal),
        discountAmount: format(discountAmount),
        taxAmount: format(taxAmount),
        totalAmount: format(totalAmount),
    };
}