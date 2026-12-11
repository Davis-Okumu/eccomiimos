import {
    beginMfaEnrollment,
    confirmMfaEnrollment,
    completeMfaChallenge,
} from '../mfa.service.js';

import {
    disableMfa,
    regenerateRecoveryCodes,
} from '../mfa-management.service.js';

import {
    beginMfaReplacement,
    confirmMfaReplacement,
} from '../mfa-replacement.service.js';

import {
    getRequestAuthentication,
} from '../auth-http.utils.js';

import {
    preventAuthenticationCaching,
    sendRotatedSessionResponse,
    serializeRecoveryCodes,
    sendMfaEnrollmentResponse,
} from '../auth-http-session.utils.js';

const ACTOR_TYPE = 'client';

function getMfaRequest(req, res) {
    preventAuthenticationCaching(res);

    return {
        auth: getRequestAuthentication(
            req,
            ACTOR_TYPE,
        ),

        requestId: req.id ?? null,
    };
}

export async function beginMfaEnrollmentController(
    req,
    res,
) {
    const context = getMfaRequest(req, res);

    const { currentPassword } = req.validated.body;

    const result = await beginMfaEnrollment({
        ...context,
        currentPassword,
    });

    return sendMfaEnrollmentResponse(
        res,
        result,
    );
}

export async function confirmMfaEnrollmentController(
    req,
    res,
) {
    const context = getMfaRequest(req, res);

    const {
        currentPassword,
        challenge,
        code,
    } = req.validated.body;

    const result = await confirmMfaEnrollment({
        ...context,
        currentPassword,
        challenge,
        code,
    });

    return sendRotatedSessionResponse(
        res,
        ACTOR_TYPE,
        result,
        {
            enabled: Boolean(result.enabled),

            mfaVerified:
                Boolean(result.mfaVerified),

            recoveryCodes:
                serializeRecoveryCodes(
                    result.recoveryCodes,
                ),

            passwordChangeRequired:
                Boolean(
                    result.passwordChangeRequired,
                ),

            emailVerificationRequired:
                Boolean(
                    result.emailVerificationRequired,
                ),
        },
    );
}

export async function completeMfaChallengeController(
    req,
    res,
) {
    const context = getMfaRequest(req, res);

    const {
        code,
        recoveryCode,
    } = req.validated.body;

    const result = await completeMfaChallenge({
        ...context,
        code,
        recoveryCode,
    });

    return sendRotatedSessionResponse(
        res,
        ACTOR_TYPE,
        result,
        {
            mfaVerified:
                Boolean(result.mfaVerified),

            passwordChangeRequired:
                Boolean(
                    result.passwordChangeRequired,
                ),

            emailVerificationRequired:
                Boolean(
                    result.emailVerificationRequired,
                ),
        },
    );
}

export async function beginMfaReplacementController(
    req,
    res,
) {
    const context = getMfaRequest(req, res);

    const {
        currentPassword,
        currentCode,
    } = req.validated.body;

    const result = await beginMfaReplacement({
        ...context,
        currentPassword,
        currentCode,
    });

    return sendMfaEnrollmentResponse(
        res,
        result,
    );
}

export async function confirmMfaReplacementController(
    req,
    res,
) {
    const context = getMfaRequest(req, res);

    const {
        currentPassword,
        currentCode,
        replacementCode,
        challenge,
    } = req.validated.body;

    const result = await confirmMfaReplacement({
        ...context,
        currentPassword,
        currentCode,
        replacementCode,
        challenge,
    });

    return sendRotatedSessionResponse(
        res,
        ACTOR_TYPE,
        result,
        {
            enabled: Boolean(result.enabled),

            replaced: Boolean(result.replaced),

            mfaVerified:
                Boolean(result.mfaVerified),

            recoveryCodes:
                serializeRecoveryCodes(
                    result.recoveryCodes,
                ),
        },
    );
}

export async function disableMfaController(
    req,
    res,
) {
    const context = getMfaRequest(req, res);

    const {
        currentPassword,
        code,
    } = req.validated.body;

    const result = await disableMfa({
        ...context,
        currentPassword,
        code,
    });

    return sendRotatedSessionResponse(
        res,
        ACTOR_TYPE,
        result,
        {
            enabled: Boolean(result.enabled),
            mfaVerified: false,
        },
    );
}

export async function regenerateRecoveryCodesController(
    req,
    res,
) {
    const context = getMfaRequest(req, res);

    const {
        currentPassword,
        code,
    } = req.validated.body;

    const result = await regenerateRecoveryCodes({
        ...context,
        currentPassword,
        code,
    });

    return sendRotatedSessionResponse(
        res,
        ACTOR_TYPE,
        result,
        {
            recoveryCodes:
                serializeRecoveryCodes(
                    result.recoveryCodes,
                ),
        },
    );
}