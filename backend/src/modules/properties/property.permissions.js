import {
    PERMISSION_CODES,
} from '../../constants/permissions.constants.js';

const registeredPermissions = new Set(PERMISSION_CODES);

export function assertRegisteredPropertyPermission(code) {
    if (
        typeof code !== 'string' ||
        !registeredPermissions.has(code)
    ) {
        throw new TypeError(
            'Unregistered property permission.',
        );
    }

    return code;
}

function cataloguePermissions(resource) {
    return Object.freeze({
        read: assertRegisteredPropertyPermission(
            `${resource}.read`,
        ),

        create: assertRegisteredPropertyPermission(
            `${resource}.create`,
        ),

        update: assertRegisteredPropertyPermission(
            `${resource}.update`,
        ),
    });
}

export const PROPERTY_PERMISSION_MAPPINGS =
    Object.freeze({
        catalogue: Object.freeze({
            property_type:
                cataloguePermissions('property-types'),

            amenity_category:
                cataloguePermissions('amenities'),

            amenity:
                cataloguePermissions('amenities'),
        }),

        features: Object.freeze({
            readDefinitions:
                assertRegisteredPropertyPermission(
                    'property-types.read',
                ),

            createDefinition:
                assertRegisteredPropertyPermission(
                    'property-types.update',
                ),
        }),

        engagementReporting:
            assertRegisteredPropertyPermission(
                'reports.read',
            ),
    });
