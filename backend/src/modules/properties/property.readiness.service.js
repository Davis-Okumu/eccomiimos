import {
    BadRequestError,
} from '../../errors/validation.error.js';

import {
    assertPropertyFeatureReadiness,
} from './property.feature.service.js';

import {
    lockPublicationUnits,
    hasPropertyCommercialHistory,
} from './property.readiness.repository.js';

export const PROPERTY_READINESS_POLICY = Object.freeze({
    maximumUnits: 10000,
    requireMatchingUnitCurrency: true,
    requirePositiveUnitPrice: true,
    allowCommercialHistoryPublication: false,
});

function assertPositivePrice(value) {
    if (
        typeof value !== 'string' ||
        !/^[0-9]{1,15}(?:\.[0-9]{1,4})?$/.test(value)
    ) {
        throw new BadRequestError(
            'Invalid unit price.',
        );
    }

    const [whole, fraction = ''] = value.split('.');

    const amount =
        BigInt(whole) * 10000n +
        BigInt(fraction.padEnd(4, '0'));

    if (amount <= 0n) {
        throw new BadRequestError(
            'Unit price must be positive.',
        );
    }
}

function assertPropertyIdentity(property) {
    if (
        !property ||
        typeof property.id !== 'string' ||
        !/^[1-9][0-9]{0,19}$/.test(property.id)
    ) {
        throw new TypeError(
            'Locked property identity required.',
        );
    }

    if (
        property.archived_at !== null ||
        property.visibility !== 'private' ||
        !['draft', 'available'].includes(property.status)
    ) {
        throw new BadRequestError(
            'Property is not eligible for publication.',
        );
    }

    if (!/^[A-Z]{3}$/.test(property.currency)) {
        throw new BadRequestError(
            'Invalid property currency.',
        );
    }
}

export function assertPropertyUnitReadiness(
    property,
    units,
) {
    if (!Array.isArray(units)) {
        throw new TypeError(
            'Locked property unit collection required.',
        );
    }

    if (
        units.length >
        PROPERTY_READINESS_POLICY.maximumUnits
    ) {
        throw new BadRequestError(
            'Property unit limit exceeded.',
        );
    }

    const identifiers = new Set();

    for (const unit of units) {
        if (
            typeof unit.id !== 'string' ||
            !/^[1-9][0-9]{0,19}$/.test(unit.id) ||
            identifiers.has(unit.id)
        ) {
            throw new BadRequestError(
                'Invalid property unit identity.',
            );
        }

        identifiers.add(unit.id);

        if (
            typeof unit.unit_number !== 'string' ||
            !unit.unit_number.trim()
        ) {
            throw new BadRequestError(
                'Property unit number is required.',
            );
        }

        if (unit.currency !== property.currency) {
            throw new BadRequestError(
                'Property and unit currencies must match.',
            );
        }

        // Commercial unit states remain subject to
        // the future sales lifecycle integration.
        if (unit.status !== 'active') {
            throw new BadRequestError(
                'Unit availability requires reconciliation.',
            );
        }

        if (unit.price !== null) {
            assertPositivePrice(unit.price);
        } else if (
            Number(property.price_on_request) !== 1
        ) {
            throw new BadRequestError(
                'A price is required for each active unit.',
            );
        }
    }

    return true;
}

/*
 * The caller must hold the parent property row lock.
 * All readiness queries use the originating transaction.
 */
export async function assertAdditionalPublicationReadiness(
    { property },
    connection,
) {
    if (
        !connection ||
        typeof connection.execute !== 'function'
    ) {
        throw new TypeError(
            'Originating transaction required.',
        );
    }

    assertPropertyIdentity(property);

    if (await hasPropertyCommercialHistory(
        property.id,
        connection,
    )) {
        throw new BadRequestError(
            'Commercial history requires lifecycle reconciliation.',
        );
    }

    // The feature assertion rejects invalid assignments
    // by throwing. A successful assertion need not
    // return a boolean value.
    const featuresReady =
        await assertPropertyFeatureReadiness(
            property,
            connection,
        );

    if (featuresReady === false) {
        throw new BadRequestError(
            'Property feature requirements are unmet.',
        );
    }

    const units = await lockPublicationUnits(
        property.id,
        connection,
    );

    assertPropertyUnitReadiness(
        property,
        units,
    );

    return true;
}
