import { appConfig } from './app.config.js';

export const integrationConfig = Object.freeze({
    mode: appConfig.useMockData
        ? 'development-preview'
        : 'unconnected',

    previewEnabled: appConfig.useMockData,

    livePublicReads: false,
    livePublicSubmissions: false,
    liveAuthentication: false,
    liveCustomerResources: false,
    livePayments: false,
    liveDocumentDownloads: false,

    contractVerificationRequired: true,
});

export function isIntegrationEnabled(feature) {
    return Object.prototype.hasOwnProperty.call(
        integrationConfig,
        feature,
    ) && integrationConfig[feature] === true;
}
