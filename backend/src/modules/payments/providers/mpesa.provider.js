import {
    createProviderHttp,
    PaymentProviderError,
    requireMinorAmount,
    requireProviderReference,
} from './provider-http.js';

function normalizePhone(value) {
    let phone = String(value ?? '')
        .trim()
        .replace(/[\s()-]/g, '')
        .replace(/^\+/, '');

    if (/^0[17]\d{8}$/.test(phone)) {
        phone = `254${phone.slice(1)}`;
    }

    if (!/^254[17]\d{8}$/.test(phone)) {
        throw new Error('Invalid Kenyan mobile number.');
    }

    return phone;
}

function timestamp() {
    const date = new Date(Date.now() + 10800000);

    return date.toISOString()
        .slice(0, 19)
        .replace(/\D/g, '');
}

export function createMpesaProvider(
    config,
    options = {},
) {
    if (!config.enabled) {
        throw new Error('M-Pesa is disabled.');
    }

    const request = createProviderHttp({
        baseUrl: config.baseUrl,
        timeoutMs: options.timeoutMs,
        fetchImpl: options.fetchImpl,
    });

    let cachedToken = null;
    let tokenExpiresAt = 0;
    let tokenRequest = null;

    async function getToken() {
        if (
            cachedToken &&
            Date.now() < tokenExpiresAt
        ) {
            return cachedToken;
        }

        if (tokenRequest) {
            return tokenRequest;
        }

        tokenRequest = (async () => {
            const authorization = Buffer.from(
                `${config.consumerKey}:${config.consumerSecret}`,
            ).toString('base64');

            const result = await request(
                '/oauth/v1/generate?grant_type=client_credentials',
                {
                    headers: {
                        Authorization: `Basic ${authorization}`,
                    },
                },
            );

            const expires = Number(result.expires_in);

            if (
                typeof result.access_token !== 'string' ||
                !result.access_token ||
                !Number.isFinite(expires) ||
                expires <= 0
            ) {
                throw new PaymentProviderError(
                    'MPESA_INVALID_TOKEN',
                );
            }

            cachedToken = result.access_token;

            tokenExpiresAt = Date.now() +
                Math.max(0, expires - 60) * 1000;

            return cachedToken;
        })();

        try {
            return await tokenRequest;
        } finally {
            tokenRequest = null;
        }
    }

    function credentials() {
        const time = timestamp();

        return {
            Timestamp: time,
            Password: Buffer.from(
                config.shortcode + config.passkey + time,
            ).toString('base64'),
        };
    }

    async function initiate(input) {
        const amountMinor = requireMinorAmount(
            input.amountMinor,
        );

        if (
            input.currency !== 'KES' ||
            amountMinor % 100 !== 0
        ) {
            throw new Error(
                'M-Pesa requires a whole-shilling KES amount.',
            );
        }

        const phone = normalizePhone(input.phone);

        const accountReference =
            requireProviderReference(input.accountReference);

        if (accountReference.length > 12) {
            throw new Error('M-Pesa reference exceeds 12 characters.');
        }

        const token = await getToken();

        const result = await request(
            '/mpesa/stkpush/v1/processrequest',
            {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${token}`,
                },
                body: {
                    BusinessShortCode: config.shortcode,
                    ...credentials(),
                    TransactionType: config.transactionType,
                    Amount: amountMinor / 100,
                    PartyA: phone,
                    PartyB: config.shortcode,
                    PhoneNumber: phone,
                    CallBackURL: config.callbackUrl,
                    AccountReference: accountReference,
                    TransactionDesc: 'Invoice payment',
                },
            },
        );

        if (
            String(result.ResponseCode) !== '0' ||
            !result.CheckoutRequestID ||
            !result.MerchantRequestID
        ) {
            throw new PaymentProviderError(
                'MPESA_INITIATION_UNCONFIRMED',
                { uncertain: true },
            );
        }

        return Object.freeze({
            provider: 'mpesa',
            status: 'pending',
            providerReference: result.CheckoutRequestID,
            merchantReference: result.MerchantRequestID,
            action: 'authorize_on_phone',
        });
    }

    async function verify(providerReference) {
        const reference = requireProviderReference(
            providerReference,
        );

        const token = await getToken();

        const result = await request(
            '/mpesa/stkpushquery/v1/query',
            {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${token}`,
                },
                body: {
                    BusinessShortCode: config.shortcode,
                    ...credentials(),
                    CheckoutRequestID: reference,
                },
            },
        );

        const code = String(result.ResultCode ?? '');

        return Object.freeze({
            provider: 'mpesa',
            providerReference: reference,
            status: code === '0'
                ? 'provider_success'
                : 'unresolved',
            resultCode: code,
            settlementAuthorized: false,
        });
    }

    return Object.freeze({
        id: 'mpesa',
        method: 'mpesa',
        initiate,
        verify,
    });
}
