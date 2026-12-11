import { z } from 'zod';

import {
    parseTemplateCreation,
    parseTemplateUpdate,
    parseTemplateActivation,
    parseTemplateMutationPublicId,
} from './communications.template-mutation.validation.js';

const credentialsSchema = z.object({
    currentPassword: z.string().min(1).max(1024),
    code: z.string().regex(/^[0-9]{6}$/),
}).strict();

const mutationEnvelopeSchema = z.object({
    input: z.record(z.string(), z.unknown()),
    credentials: credentialsSchema,
}).strict();

const activationEnvelopeSchema = z.object({
    reason: z.string(),
    credentials: credentialsSchema,
}).strict();

const publicIdParamsSchema = z.object({
    publicId: z.string(),
}).strict();

function invalidRequest() {
    const error = new Error(
        'Invalid communication template mutation request.',
    );

    error.status = 400;
    error.statusCode = 400;
    error.code = 'INVALID_TEMPLATE_MUTATION_REQUEST';

    return error;
}

function parseSafely(callback) {
    try {
        return callback();
    } catch (error) {
        if (error instanceof z.ZodError) {
            throw invalidRequest();
        }

        throw error;
    }
}

function parsePublicId(params) {
    const parsed = publicIdParamsSchema.parse(params);

    return parseTemplateMutationPublicId(
        parsed.publicId,
    );
}

export function parseTemplateCreationRequest(body) {
    return parseSafely(() => {
        const envelope = mutationEnvelopeSchema.parse(body);

        return Object.freeze({
            input: parseTemplateCreation(envelope.input),
            credentials: Object.freeze({
                ...envelope.credentials,
            }),
        });
    });
}

export function parseTemplateUpdateRequest(body, params) {
    return parseSafely(() => {
        const envelope = mutationEnvelopeSchema.parse(body);

        return Object.freeze({
            publicId: parsePublicId(params),
            input: parseTemplateUpdate(envelope.input),
            credentials: Object.freeze({
                ...envelope.credentials,
            }),
        });
    });
}

export function parseTemplateActivationRequest(
    body,
    params,
    active,
) {
    if (typeof active !== 'boolean') {
        throw new TypeError(
            'Trusted activation operation required.',
        );
    }

    return parseSafely(() => {
        const envelope = activationEnvelopeSchema.parse(body);

        return Object.freeze({
            publicId: parsePublicId(params),
            input: parseTemplateActivation({
                active,
                reason: envelope.reason,
            }),
            credentials: Object.freeze({
                ...envelope.credentials,
            }),
        });
    });
}

export const TEMPLATE_MUTATION_HTTP_VALIDATION_CAPABILITIES =
    Object.freeze({
        strictRequestEnvelope: true,
        strictCredentialEnvelope: true,
        currentPasswordRequired: true,
        totpCodeRequired: true,
        recoveryCodeAccepted: false,
        trustedActivationOperation: true,
        publicIdValidation: true,
        requestSuppliedAuthorityAllowed: false,
        requestSuppliedAuditContextAllowed: false,
        requestSuppliedClassificationAllowed: false,
        validationDetailsExposed: false,
    });
