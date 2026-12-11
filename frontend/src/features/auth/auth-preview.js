import { appConfig } from '../../config/app.config.js';

export const accountPreviewEnabled =
    appConfig.isDevelopment && appConfig.useMockData;

export const authenticationAvailable = false;

export const authenticationNotice =
    'Live authentication is not connected yet. No credentials will be submitted or stored.';
