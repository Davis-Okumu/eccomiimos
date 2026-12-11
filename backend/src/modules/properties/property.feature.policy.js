import {
    BadRequestError,
} from '../../errors/validation.error.js';

export const PROPERTY_FEATURE_VALUE_TYPE = Object.freeze({
    TEXT: 'text',
    NUMBER: 'number',
    BOOLEAN: 'boolean',
    SELECT: 'select',
    MULTI_SELECT: 'multi_select',
});

export const PROPERTY_FEATURE_LIMITS = Object.freeze({
    maximumAssignments: 200,
    maximumOptions: 100,
    maximumTextLength: 5000,
    maximumOptionLength: 150,
});

function invalid(message) {
    throw new BadRequestError(message);
}

export function parseFeatureOptions(raw) {
    if (raw === null || raw === undefined) {
        return [];
    }

    let options;

    try {
        options = typeof raw === 'string'
            ? JSON.parse(raw)
            : raw;
    } catch {
        invalid('Invalid stored feature options.');
    }

    if (
        !Array.isArray(options) ||
        options.length > PROPERTY_FEATURE_LIMITS.maximumOptions ||
        options.some((option) =>
            typeof option !== 'string' ||
            option.length === 0 ||
            option.length > 150
        ) ||
        new Set(options).size !== options.length
    ) {
        invalid('Invalid feature options.');
    }

    return options;
}

export function normalizeFeatureValue(definition, value) {
    if (Number(definition.is_active) !== 1) {
        invalid('Inactive property feature.');
    }

    const result = {
        text: null,
        number: null,
        boolean: null,
        json: null,
    };

    switch (definition.value_type) {
        case PROPERTY_FEATURE_VALUE_TYPE.TEXT: {
            if (typeof value !== 'string') {
                invalid('Text feature requires a string.');
            }

            const normalized = value.trim();

            if (
                !normalized ||
                normalized.length >
                    PROPERTY_FEATURE_LIMITS.maximumTextLength
            ) {
                invalid('Invalid text feature value.');
            }

            result.text = normalized;
            break;
        }

        case PROPERTY_FEATURE_VALUE_TYPE.NUMBER: {
            if (
                typeof value !== 'string' ||
                !/^-?(?:0|[1-9][0-9]{0,12})(?:\.[0-9]{1,6})?$/.test(value)
            ) {
                invalid('Invalid decimal feature value.');
            }

            result.number = value;
            break;
        }

        case PROPERTY_FEATURE_VALUE_TYPE.BOOLEAN: {
            if (typeof value !== 'boolean') {
                invalid('Boolean feature requires true or false.');
            }

            result.boolean = Number(value);
            break;
        }

        case PROPERTY_FEATURE_VALUE_TYPE.SELECT: {
            const options = parseFeatureOptions(
                definition.options_json,
            );

            if (
                typeof value !== 'string' ||
                !options.includes(value)
            ) {
                invalid('Invalid feature selection.');
            }

            result.text = value;
            break;
        }

        case PROPERTY_FEATURE_VALUE_TYPE.MULTI_SELECT: {
            const options = parseFeatureOptions(
                definition.options_json,
            );

            if (
                !Array.isArray(value) ||
                value.length === 0 ||
                value.length > options.length ||
                new Set(value).size !== value.length ||
                value.some((item) =>
                    typeof item !== 'string' ||
                    !options.includes(item)
                )
            ) {
                invalid('Invalid multiple feature selection.');
            }

            result.json = JSON.stringify(value);
            break;
        }

        default:
            invalid('Unsupported feature value type.');
    }

    return Object.freeze(result);
}

export function assertRequiredFeatures(definitions, assignments) {
    const assigned = new Set(
        assignments.map((item) => String(item.featureId)),
    );

    const missing = definitions.filter((definition) =>
        Number(definition.is_active) === 1 &&
        Number(definition.is_required) === 1 &&
        !assigned.has(String(definition.id))
    );

    if (missing.length > 0) {
        invalid('Required property features are missing.');
    }
}
