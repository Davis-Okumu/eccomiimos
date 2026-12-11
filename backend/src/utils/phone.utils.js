export function normalizePhoneNumber(
    value,
    defaultCountry = 'KE',
) {
    if (typeof value !== 'string') {
        throw new TypeError('Phone number must be a string.');
    }

    let phone = value
        .trim()
        .replace(/[\s().-]/g, '');

    if (phone.startsWith('00')) {
        phone = `+${phone.slice(2)}`;
    }

    if (
        !phone.startsWith('+') &&
        defaultCountry === 'KE'
    ) {
        if (/^0\d{9}$/.test(phone)) {
            phone = `+254${phone.slice(1)}`;
        } else if (/^254\d{9}$/.test(phone)) {
            phone = `+${phone}`;
        } else if (/^[17]\d{8}$/.test(phone)) {
            phone = `+254${phone}`;
        }
    }

    if (!/^\+[1-9]\d{7,14}$/.test(phone)) {
        throw new TypeError('Invalid international phone format.');
    }

    if (
        phone.startsWith('+254') &&
        !/^\+254\d{9}$/.test(phone)
    ) {
        throw new TypeError('Invalid Kenyan phone number length.');
    }

    return phone;
}

export function isValidPhoneNumber(value, country = 'KE') {
    try {
        normalizePhoneNumber(value, country);
        return true;
    } catch {
        return false;
    }
}

export function isKenyanMobileNumber(value) {
    try {
        return /^\+254[17]\d{8}$/.test(
            normalizePhoneNumber(value),
        );
    } catch {
        return false;
    }
}

export function maskPhoneNumber(value) {
    const phone = normalizePhoneNumber(value);

    return `${phone.slice(0, 4)}****${phone.slice(-3)}`;
}
