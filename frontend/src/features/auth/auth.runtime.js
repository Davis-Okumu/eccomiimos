import {
    apiClient as businessApiClient,
} from '../../api/api.client.js';
import {
    installSessionInvalidation,
} from './session-invalidation.mjs';

import {
    queryClient,
} from '../../api/query.client.js';
import axios from 'axios';

import {
    appConfig,
} from '../../config/app.config.js';

import {
    clearCsrfToken,
    setCsrfToken,
} from '../../api/api.client.js';

import {
    createSessionController,
    SESSION_STATUS,
} from './auth-session.core.mjs';

import {
    createAuthenticationApi,
} from './auth-api.adapter.mjs';

import {
    validateCsrfToken,
} from './auth-api.contract.mjs';

import { integrationConfig } from '../../config/integration.config.js';

export function isAuthenticationEnabled() {
    return integrationConfig.liveAuthentication === true;
}

let authenticationCsrfToken = null;

const csrf = Object.freeze({
    set(value) {
        authenticationCsrfToken =
            validateCsrfToken(value);

        setCsrfToken(authenticationCsrfToken);
    },

    clear() {
        authenticationCsrfToken = null;
        clearCsrfToken();
    },
});

/*
 * This private Axios client is used solely by the
 * authentication adapter's fixed endpoint allowlist.
 *
 * It does not enable the administrator business API or
 * bypass the customer integration feature switches.
 */
const authenticationClient = axios.create({
    baseURL: appConfig.apiBaseUrl,
    timeout: 20000,
    withCredentials: true,
    headers: {
        Accept: 'application/json',
    },
});

const adapter = createAuthenticationApi({
    actorType: 'client',

    client: authenticationClient,

    isEnabled: isAuthenticationEnabled,

    getCsrfToken() {
        return authenticationCsrfToken;
    },
});

export const authenticationController =
    createSessionController({
        actorType: 'client',

        isEnabled: isAuthenticationEnabled,
        adapter,
        csrf,
    });

let restoration = null;

export function initializeAuthentication() {
    if (!isAuthenticationEnabled()) {
        return Promise.resolve(
            authenticationController.getSnapshot(),
        );
    }

    if (restoration) {
        return restoration;
    }

    if (
        authenticationController.getSnapshot().status !==
        SESSION_STATUS.UNKNOWN
    ) {
        return Promise.resolve(
            authenticationController.getSnapshot(),
        );
    }

    restoration = authenticationController.restore()
        .finally(() => {
            restoration = null;
        });

    return restoration;
}

installSessionInvalidation({
    client: businessApiClient,

    controller:
        authenticationController,

    queryClient,

    actorType: 'client',

    isEnabled:
        isAuthenticationEnabled,
});
