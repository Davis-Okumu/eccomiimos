import {
    PRIVACY_REQUEST_STATUS,
    assertPrivacyRequestType,
    assertPrivacyRequestStatus,
    canTransitionPrivacyRequest,
    normalizePrivacyRequestDescription,
} from './privacy-request.policy.js';

export const PRIVACY_SERIALIZATION_POLICY =
    Object.freeze({
        exposeInternalDatabaseIds: false,
        exposeCustomerAdministratorIdentity: false,
        exposeDescriptionInLists: false,
        exposeDescriptionInDetails: true,
        exposeRawDatabaseRecords: false,
        automaticErasureEnabled: false,
    });

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertRecord(record) {
    if (
        !record ||
        typeof record !== 'object' ||
        Array.isArray(record)
    ) {
        throw new TypeError(
            'Invalid privacy request record.',
        );
    }

    return record;
}

function normalizePublicId(value, nullable = false) {
    if (value == null && nullable) {
        return null;
    }

    if (
        typeof value !== 'string' ||
        !UUID_PATTERN.test(value)
    ) {
        throw new TypeError(
            'Invalid privacy request public identity.',
        );
    }

    return value.toLowerCase();
}

function serializeDate(value, nullable = true) {
    if (value == null) {
        if (nullable) {
            return null;
        }

        throw new TypeError(
            'Required privacy request date is missing.',
        );
    }

    let date;

    if (value instanceof Date) {
        date = value;
    } else if (typeof value === 'string') {
        const databasePattern =
            /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?$/;

        const isoPattern =
            /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/;

        if (
            !databasePattern.test(value) &&
            !isoPattern.test(value)
        ) {
            throw new TypeError(
                'Invalid privacy request date format.',
            );
        }

        let normalized = value.replace(' ', 'T');

        if (!normalized.endsWith('Z')) {
            normalized += 'Z';
        }

        normalized = normalized.replace(
            /(?:\.(\d{1,6}))?Z$/,
            (_, fraction) =>
                `.${(fraction ?? '')
                    .padEnd(3, '0')
                    .slice(0, 3)}Z`,
        );

        date = new Date(normalized);

        if (
            !Number.isFinite(date.getTime()) ||
            date.toISOString() !== normalized
        ) {
            throw new TypeError(
                'Invalid privacy request calendar date.',
            );
        }
    } else {
        throw new TypeError(
            'Invalid privacy request date value.',
        );
    }

    if (!Number.isFinite(date.getTime())) {
        throw new TypeError(
            'Invalid privacy request date.',
        );
    }

    return date.toISOString();
}

function serializeBase(record) {
    assertRecord(record);

    return {
        publicId: normalizePublicId(
            record.public_id,
        ),

        requestType: assertPrivacyRequestType(
            record.request_type,
        ),

        status: assertPrivacyRequestStatus(
            record.status,
        ),

        verifiedAt: serializeDate(
            record.verified_at,
        ),

        dueAt: serializeDate(
            record.due_at,
        ),

        completedAt: serializeDate(
            record.completed_at,
        ),

        createdAt: serializeDate(
            record.created_at,
            false,
        ),

        updatedAt: serializeDate(
            record.updated_at,
            false,
        ),
    };
}

/**
 * Customer list projection.
 *
 * Never include client IDs, administrator IDs,
 * assignment information or free-text descriptions.
 */
export function serializeCustomerPrivacyRequest(
    record,
) {
    const base = serializeBase(record);

    return {
        ...base,

        canCancel: canTransitionPrivacyRequest(
            base.status,
            PRIVACY_REQUEST_STATUS.CANCELLED,
        ),
    };
}

/**
 * Customer detail projection.
 *
 * Ownership must be enforced before serialization.
 */
export function serializeCustomerPrivacyRequestDetail(
    record,
) {
    return {
        ...serializeCustomerPrivacyRequest(record),

        description:
            normalizePrivacyRequestDescription(
                record.description,
            ),
    };
}

/**
 * Administrator list projection.
 *
 * Public identities are allowed. Internal numeric
 * database identities remain excluded.
 */
export function serializeAdministratorPrivacyRequest(
    record,
) {
    return {
        ...serializeBase(record),

        clientPublicId: normalizePublicId(
            record.client_public_id,
            true,
        ),

        assignedAdministratorPublicId:
            normalizePublicId(
                record.assigned_admin_public_id,
                true,
            ),
    };
}

export function serializeAdministratorPrivacyRequestDetail(
    record,
) {
    return {
        ...serializeAdministratorPrivacyRequest(
            record,
        ),

        description:
            normalizePrivacyRequestDescription(
                record.description,
            ),
    };
}

export function serializeCustomerPrivacyRequests(
    records,
) {
    if (!Array.isArray(records)) {
        throw new TypeError(
            'Privacy request records must be an array.',
        );
    }

    return records.map(
        serializeCustomerPrivacyRequest,
    );
}

export function serializeAdministratorPrivacyRequests(
    records,
) {
    if (!Array.isArray(records)) {
        throw new TypeError(
            'Privacy request records must be an array.',
        );
    }

    return records.map(
        serializeAdministratorPrivacyRequest,
    );
}
