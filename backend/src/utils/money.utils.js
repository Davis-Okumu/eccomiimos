import Decimal from 'decimal.js';

import {
    BUSINESS_DEFAULTS,
    SUPPORTED_CURRENCIES,
} from '../constants/app.constants.js';

const MoneyDecimal = Decimal.clone({
    precision: 40,
    rounding: Decimal.ROUND_HALF_UP,
});

export function toDecimal(value) {
    if (
        typeof value !== 'string' &&
        typeof value !== 'number' &&
        !Decimal.isDecimal(value)
    ) {
        throw new TypeError('Invalid decimal value.');
    }

    if (
        typeof value === 'string' &&
        !/^-?\d{1,24}(?:\.\d{1,12})?$/.test(value)
    ) {
        throw new TypeError('Invalid decimal representation.');
    }

    if (
        typeof value === 'number' &&
        (
            !Number.isFinite(value) ||
            Math.abs(value) > Number.MAX_SAFE_INTEGER
        )
    ) {
        throw new RangeError('Unsafe numeric value.');
    }

    const result = new MoneyDecimal(value);

    if (
        !result.isFinite() ||
        result.abs().gte('1e24')
    ) {
        throw new RangeError('Decimal value exceeds supported range.');
    }

    return result;
}

export function roundMoney(value, scale = 2) {
    if (
        !Number.isSafeInteger(scale) ||
        scale < 0 ||
        scale > 8
    ) {
        throw new RangeError('Invalid decimal scale.');
    }

    return toDecimal(value).toFixed(scale);
}

export function addMoney(...values) {
    const total = values.reduce(
        (sum, value) => sum.plus(toDecimal(value)),
        new MoneyDecimal(0),
    );

    return roundMoney(total);
}

export function subtractMoney(left, right) {
    return roundMoney(
        toDecimal(left).minus(toDecimal(right)),
    );
}

export function multiplyMoney(amount, quantity) {
    return roundMoney(
        toDecimal(amount).times(toDecimal(quantity)),
    );
}

export function divideMoney(amount, divisor) {
    const denominator = toDecimal(divisor);

    if (denominator.isZero()) {
        throw new RangeError('Division by zero.');
    }

    return roundMoney(
        toDecimal(amount).dividedBy(denominator),
    );
}

export function calculatePercentage(amount, percentage) {
    return roundMoney(
        toDecimal(amount)
            .times(toDecimal(percentage))
            .dividedBy(100),
    );
}

export function calculateLineTotal({
    quantity,
    unitPrice,
    discount = '0',
    taxRate = '0',
}) {
    const units = toDecimal(quantity);
    const price = toDecimal(unitPrice);
    const reduction = toDecimal(discount);
    const rate = toDecimal(taxRate);

    if (
        units.isNegative() ||
        price.isNegative() ||
        reduction.isNegative() ||
        rate.isNegative() ||
        rate.greaterThan(100)
    ) {
        throw new RangeError('Invalid financial line values.');
    }

    const subtotal = toDecimal(
        roundMoney(units.times(price)),
    );

    const roundedDiscount = toDecimal(
        roundMoney(reduction),
    );

    if (roundedDiscount.greaterThan(subtotal)) {
        throw new RangeError('Discount exceeds subtotal.');
    }

    const taxableAmount = subtotal.minus(roundedDiscount);

    const tax = toDecimal(
        roundMoney(
            taxableAmount.times(rate).dividedBy(100),
        ),
    );

    return {
        subtotal: roundMoney(subtotal),
        discount: roundMoney(roundedDiscount),
        taxableAmount: roundMoney(taxableAmount),
        tax: roundMoney(tax),
        total: roundMoney(taxableAmount.plus(tax)),
    };
}

export function compareMoney(left, right) {
    return toDecimal(left).comparedTo(toDecimal(right));
}

export function formatMoney(
    value,
    currency = BUSINESS_DEFAULTS.CURRENCY,
    locale = BUSINESS_DEFAULTS.LOCALE,
) {
    if (!SUPPORTED_CURRENCIES.includes(currency)) {
        throw new RangeError('Unsupported currency.');
    }

    const amount = roundMoney(value);

    return new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(amount);
}
