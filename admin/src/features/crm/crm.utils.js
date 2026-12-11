import { crmModules } from './crm.constants.js';

export function quotationTotals(record) {
    const items = Array.isArray(record.items) ? record.items : [];

    const subtotalCents = items.reduce((total, item) => {
        const quantity = Number(item.quantity);
        const price = Number(item.unitPrice);

        if (
            !Number.isFinite(quantity) ||
            !Number.isFinite(price) ||
            quantity < 0 ||
            price < 0
        ) return total;

        return total + Math.round(quantity * price * 100);
    }, 0);

    const discountRate = Math.min(
        100, Math.max(0, Number(record.discountRate) || 0),
    );

    const taxRate = Math.min(
        100, Math.max(0, Number(record.taxRate) || 0),
    );

    const discountCents = Math.round(
        subtotalCents * discountRate / 100,
    );

    const taxableCents = subtotalCents - discountCents;

    const taxCents = Math.round(
        taxableCents * taxRate / 100,
    );

    return {
        subtotal: subtotalCents / 100,
        discount: discountCents / 100,
        taxable: taxableCents / 100,
        tax: taxCents / 100,
        total: (taxableCents + taxCents) / 100,
    };
}

export function validateCrmRecord(type, record, records) {
    const config = crmModules[type];

    if (!config) return 'Unknown record type.';

    if (!config.statuses.includes(record.status)) {
        return 'Select a valid status.';
    }

    for (const field of config.fields) {
        const value = record[field.name];

        if (
            field.required &&
            !String(value ?? '').trim()
        ) {
            return `${field.label} is required.`;
        }

        if (
            field.options &&
            value &&
            !field.options.includes(value)
        ) {
            return `${field.label} is invalid.`;
        }

        if (
            field.type === 'number' &&
            value !== '' &&
            value !== null &&
            value !== undefined &&
            (!Number.isFinite(Number(value)) || Number(value) < 0)
        ) {
            return `${field.label} must be a non-negative number.`;
        }
    }

    if (
        record.customerId &&
        !records.customers.some(item => item.id === record.customerId)
    ) {
        return 'Select an existing customer.';
    }

    if (type === 'customers' || type === 'leads') {
        if (!record.email?.trim() && !record.phone?.trim()) {
            return 'Provide an email address or phone number.';
        }
    }

    if (type === 'appointments') {
        const duration = Number(record.duration);

        if (
            !Number.isInteger(duration) ||
            duration < 15 ||
            duration > 480
        ) {
            return 'Appointment duration must be 15 to 480 minutes.';
        }

        const activeStatuses = ['pending', 'confirmed'];

        if (activeStatuses.includes(record.status)) {
            const start = Date.parse(
                `${record.date}T${record.time}:00+03:00`,
            );

            if (!Number.isFinite(start)) {
                return 'Enter a valid appointment date and time.';
            }

            const end = start + duration * 60000;

            const conflict = records.appointments.some(item => {
                if (
                    item.id === record.id ||
                    !activeStatuses.includes(item.status)
                ) return false;

                const sameCustomer =
                    item.customerId === record.customerId;

                const sameAssignee =
                    record.assignedTo?.trim() &&
                    item.assignedTo?.trim().toLowerCase() ===
                    record.assignedTo.trim().toLowerCase();

                if (!sameCustomer && !sameAssignee) return false;

                const otherStart = Date.parse(
                    `${item.date}T${item.time}:00+03:00`,
                );

                const otherEnd =
                    otherStart + Number(item.duration) * 60000;

                return start < otherEnd && end > otherStart;
            });

            if (conflict) {
                return 'This appointment overlaps an existing booking.';
            }
        }
    }

    if (type === 'quotations') {
        if (record.validUntil < record.issueDate) {
            return 'Validity date cannot precede the issue date.';
        }

        if (!record.items?.length || record.items.length > 100) {
            return 'Provide between 1 and 100 quotation items.';
        }

        for (const item of record.items) {
            if (
                !item.description?.trim() ||
                !Number.isFinite(Number(item.quantity)) ||
                Number(item.quantity) <= 0 ||
                Number(item.quantity) > 1000000 ||
                !Number.isFinite(Number(item.unitPrice)) ||
                Number(item.unitPrice) < 0 ||
                Number(item.unitPrice) > 1000000000
            ) {
                return 'Each quotation item requires a valid description, quantity and unit price.';
            }
        }

        for (const rate of [record.discountRate, record.taxRate]) {
            if (
                !Number.isFinite(Number(rate)) ||
                Number(rate) < 0 ||
                Number(rate) > 100
            ) {
                return 'Discount and tax rates must be between 0 and 100.';
            }
        }
    }

    return '';
}