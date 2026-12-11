import {
    randomBytes,
    randomUUID,
} from 'node:crypto';

import { DateTime } from 'luxon';

import {
    BUSINESS_DEFAULTS,
} from '../constants/app.constants.js';

export const REFERENCE_PREFIXES = Object.freeze({
    PROPERTY: 'PRP',
    PROPERTY_OFFER: 'OFR',
    PROPERTY_RESERVATION: 'RSV',
    PROPERTY_SALE: 'SAL',
    CONSTRUCTION_REQUEST: 'CON',
    PROJECT: 'PRJ',
    CLIENT: 'CLT',
    LEAD: 'LED',
    ENQUIRY: 'ENQ',
    APPOINTMENT: 'APT',
    QUOTATION: 'QTN',
    CONTRACT: 'CTR',
    INVOICE: 'INV',
    PAYMENT: 'PAY',
    RECEIPT: 'RCT',
    EXPENSE: 'EXP',
    CONTRACTOR: 'CNT',
    SUPPLIER: 'SUP',
    PURCHASE_REQUEST: 'PRQ',
    PURCHASE_ORDER: 'PO',
    DOCUMENT: 'DOC',
});

export function generateUuid() {
    return randomUUID();
}

export function generateBusinessReference(
    prefix,
    date = new Date(),
) {
    if (
        typeof prefix !== 'string' ||
        !/^[A-Z]{2,8}$/.test(prefix)
    ) {
        throw new TypeError('Invalid business reference prefix.');
    }

    if (!(date instanceof Date)) {
        throw new TypeError('Reference date must be a Date.');
    }

    const timestamp = DateTime.fromJSDate(date, {
        zone: BUSINESS_DEFAULTS.TIMEZONE,
    });

    if (!timestamp.isValid) {
        throw new RangeError('Invalid reference date.');
    }

    const suffix = randomBytes(8)
        .toString('hex')
        .toUpperCase();

    return [
        prefix,
        timestamp.toFormat('yyyyMMdd'),
        suffix,
    ].join('-');
}

export function generatePropertyReference() {
    return generateBusinessReference(
        REFERENCE_PREFIXES.PROPERTY,
    );
}

export function generateProjectReference() {
    return generateBusinessReference(
        REFERENCE_PREFIXES.PROJECT,
    );
}

export function generateQuotationReference() {
    return generateBusinessReference(
        REFERENCE_PREFIXES.QUOTATION,
    );
}

export function generateInvoiceReference() {
    return generateBusinessReference(
        REFERENCE_PREFIXES.INVOICE,
    );
}
