const env = import.meta.env;

export const appConfig = Object.freeze({
    name: env.VITE_APP_NAME || 'ECCOMIIMOS Admin',
    apiBaseUrl: env.VITE_API_BASE_URL || '/api/v1',
    currency: env.VITE_DEFAULT_CURRENCY || 'KES',
    locale: env.VITE_DEFAULT_LOCALE || 'en-KE',
    timezone: env.VITE_DEFAULT_TIMEZONE || 'Africa/Nairobi',

    isDevelopment: env.DEV,
    isProduction: env.PROD,

    previewEnabled:
        env.DEV &&
        String(env.VITE_ADMIN_PREVIEW).toLowerCase() === 'true',

    liveAuthentication: false,
    liveApiEnabled: false,
});
