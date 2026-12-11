const env = import.meta.env;

function readBoolean(value, fallback = false) {
    if (value === undefined) {
        return fallback;
    }

    return value === 'true';
}

export const appConfig = Object.freeze({
    name: env.VITE_APP_NAME || 'ECCOMIIMOS',

    apiBaseUrl:
        env.VITE_API_BASE_URL || '/api/v1',

    siteUrl:
        env.VITE_SITE_URL || 'http://localhost:5173',

    useMockData:
        env.DEV &&
        readBoolean(env.VITE_USE_MOCK_DATA, true),

    currency:
        env.VITE_DEFAULT_CURRENCY || 'KES',

    locale:
        env.VITE_DEFAULT_LOCALE || 'en-KE',

    timezone:
        env.VITE_DEFAULT_TIMEZONE || 'Africa/Nairobi',

    isDevelopment: env.DEV,

    isProduction: env.PROD,
});
