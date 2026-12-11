function resolveWebhookSigningSecrets(env) {
    const primary = String(
        env.PAYSTACK_WEBHOOK_SIGNING_SECRET ?? '',
    ).trim();

    const previous = String(
        env.PAYSTACK_WEBHOOK_PREVIOUS_SIGNING_SECRET ?? '',
    ).trim();

    for (const secret of [primary, previous]) {
        if (
            secret &&
            (
                !/^whsec_[^\s]+$/.test(secret) ||
                secret.length > 256
            )
        ) {
            throw new Error(
                'Invalid Paystack webhook signing secret.',
            );
        }
    }

    if (previous && !primary) {
        throw new Error(
            'Primary webhook signing secret required.',
        );
    }

    return Object.freeze(
        [...new Set(
            [primary, previous].filter(Boolean),
        )],
    );
}
function booleanSetting(env, name, fallback = false) {
    const value = env[name];

    if (value === undefined || value === '') {
        return fallback;
    }

    if (String(value).toLowerCase() === 'true') {
        return true;
    }

    if (String(value).toLowerCase() === 'false') {
        return false;
    }

    throw new Error(`Invalid payment setting: ${name}`);
}

function required(env, name) {
    const value = String(env[name] ?? '').trim();

    if (!value) {
        throw new Error(`Missing payment setting: ${name}`);
    }

    return value;
}

function httpsUrl(env, name) {
    const value = required(env, name);
    let url;

    try {
        url = new URL(value);
    } catch {
        throw new Error(`Invalid payment URL: ${name}`);
    }

    if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.hash
    ) {
        throw new Error(`Invalid payment URL: ${name}`);
    }

    return url.toString();
}

function validateMpesaLimits(env) {
    function readLimit(name, fallback) {
        const raw = String(env[name] ?? fallback);

        if (!/^[1-9]\d{0,14}$/.test(raw)) {
            throw new Error(`Invalid ${name}.`);
        }

        const value = Number(raw);

        if (!Number.isSafeInteger(value) || value % 100 !== 0) {
            throw new Error(`Invalid ${name}.`);
        }

        return value;
    }

    const minimumMinor = readLimit(
        'MPESA_PAYMENT_MIN_MINOR',
        '100',
    );

    const maximumMinor = readLimit(
        'MPESA_PAYMENT_MAX_MINOR',
        '15000000',
    );

    if (maximumMinor < minimumMinor) {
        throw new Error('Invalid M-Pesa payment limits.');
    }

    return Object.freeze({
        minimumMinor,
        maximumMinor,
    });
}

export function createOnlinePaymentConfig(
    env = process.env,
) {
    const enabled = booleanSetting(
        env,
        'PAYMENTS_ENABLED',
    );

    const mode = env.PAYMENTS_MODE || 'sandbox';

    if (!['sandbox', 'production'].includes(mode)) {
        throw new Error('Invalid PAYMENTS_MODE.');
    }

    const mpesaEnabled = enabled && booleanSetting(
        env,
        'MPESA_ENABLED',
    );

    const cardEnabled = enabled && booleanSetting(
        env,
        'CARD_PAYMENTS_ENABLED',
    );

    const timeoutMs = Number(
        env.PAYMENTS_TIMEOUT_MS || 30000,
    );

    if (
        !Number.isInteger(timeoutMs) ||
        timeoutMs < 1000 ||
        timeoutMs > 60000
    ) {
        throw new Error('Invalid PAYMENTS_TIMEOUT_MS.');
    }

    const mpesaProvider =
        env.MPESA_PAYMENT_PROVIDER || 'daraja';

    if (!['daraja', 'paystack'].includes(mpesaProvider)) {
        throw new Error('Unsupported M-Pesa provider.');
    }

    let mpesa = Object.freeze({
        enabled: false,
        provider: mpesaProvider,
    });
    let card = Object.freeze({ enabled: false });

    if (mpesaEnabled && mpesaProvider === 'daraja') {
        const environment =
            env.MPESA_ENVIRONMENT || 'sandbox';

        if (environment !== mode) {
            throw new Error('M-Pesa environment mismatch.');
        }

        const transactionType =
            env.MPESA_TRANSACTION_TYPE ||
            'CustomerPayBillOnline';

        if (![
            'CustomerPayBillOnline',
            'CustomerBuyGoodsOnline',
        ].includes(transactionType)) {
            throw new Error('Invalid M-Pesa transaction type.');
        }

        const shortcode = required(env, 'MPESA_SHORTCODE');

        if (!/^\d{5,10}$/.test(shortcode)) {
            throw new Error('Invalid M-Pesa shortcode.');
        }

        mpesa = Object.freeze({
            enabled: true,
            environment,
            shortcode,
            transactionType,
            consumerKey: required(env, 'MPESA_CONSUMER_KEY'),
            consumerSecret: required(
                env,
                'MPESA_CONSUMER_SECRET',
            ),
            passkey: required(env, 'MPESA_PASSKEY'),
            callbackUrl: httpsUrl(env, 'MPESA_CALLBACK_URL'),
            baseUrl: environment === 'production'
                ? 'https://api.safaricom.co.ke'
                : 'https://sandbox.safaricom.co.ke',
        });
    }

    if (
        cardEnabled ||
        (mpesaEnabled && mpesaProvider === 'paystack')
    ) {
        const provider =
            env.CARD_PAYMENT_PROVIDER || 'paystack';

        if (provider !== 'paystack') {
            throw new Error('Unsupported card provider.');
        }

        const secretKey = required(
            env,
            'PAYSTACK_SECRET_KEY',
        );

        const expectedPrefix = mode === 'production'
            ? 'sk_live_'
            : 'sk_test_';

        if (!secretKey.startsWith(expectedPrefix)) {
            throw new Error('Paystack environment mismatch.');
        }

        card = Object.freeze({
            enabled: true,
            provider,
            secretKey,
            webhookSigningSecrets:
                resolveWebhookSigningSecrets(env),
            callbackUrl: httpsUrl(
                env,
                'PAYSTACK_CALLBACK_URL',
            ),
            baseUrl: 'https://api.paystack.co',
        });
    }

    if (mpesaEnabled && mpesaProvider === 'paystack') {
        mpesa = Object.freeze({
            ...card,
            enabled: true,
            provider: 'paystack',
        });

        if (!cardEnabled) {
            card = Object.freeze({ enabled: false });
        }
    }

    const mpesaLimits = validateMpesaLimits(env);

    return Object.freeze({
        enabled,
        mode,
        mpesaLimits,
        currency: 'KES',
        timeoutMs,
        mpesa,
        card,
    });
}
