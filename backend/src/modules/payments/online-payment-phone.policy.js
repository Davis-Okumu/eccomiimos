export function normalizeMpesaPhone(value) {
    if (typeof value !== 'string') {
        throw new Error('A valid Kenyan mobile number is required.');
    }

    const phone = value.trim();

    if (/^0[17]\d{8}$/.test(phone)) {
        return '+254' + phone.slice(1);
    }

    if (/^254[17]\d{8}$/.test(phone)) {
        return '+' + phone;
    }

    if (/^\+254[17]\d{8}$/.test(phone)) {
        return phone;
    }

    throw new Error('A valid Kenyan mobile number is required.');
}
