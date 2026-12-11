export class PaymentProviderError extends Error {
    constructor(code, options = {}) {
        super(code);
        this.name = 'PaymentProviderError';
        this.code = code;
        this.uncertain = options.uncertain === true;
        this.httpStatus = options.httpStatus ?? null;
    }
}

export function createProviderHttp({
    baseUrl,
    timeoutMs = 30000,
    fetchImpl = globalThis.fetch,
}) {
    const base = new URL(baseUrl);

    if (base.protocol !== 'https:') {
        throw new Error('Provider transport requires HTTPS.');
    }

    return async function request(path, options = {}) {
        const url = new URL(path, base);

        if (url.origin !== base.origin) {
            throw new Error('Invalid provider destination.');
        }

        const method = options.method || 'GET';

        let response;

        try {
            response = await fetchImpl(url, {
                method,
                headers: {
                    Accept: 'application/json',
                    ...options.headers,
                    ...(options.body === undefined
                        ? {}
                        : {
                            'Content-Type': 'application/json',
                        }),
                },
                body: options.body === undefined
                    ? undefined
                    : JSON.stringify(options.body),
                signal: AbortSignal.timeout(timeoutMs),
                redirect: 'error',
            });
        } catch {
            throw new PaymentProviderError(
                'PROVIDER_NETWORK_ERROR',
                { uncertain: method !== 'GET' },
            );
        }

        if (!response.ok) {
            throw new PaymentProviderError(
                'PROVIDER_HTTP_ERROR',
                {
                    httpStatus: response.status,
                    uncertain: method !== 'GET',
                },
            );
        }

        try {
            return await response.json();
        } catch {
            throw new PaymentProviderError(
                'PROVIDER_INVALID_RESPONSE',
                { uncertain: method !== 'GET' },
            );
        }
    };
}

export function requireProviderReference(value) {
    if (
        typeof value !== 'string' ||
        !/^[A-Za-z0-9_.=-]{1,100}$/.test(value)
    ) {
        throw new Error('Invalid provider reference.');
    }

    return value;
}

export function requireMinorAmount(value) {
    if (
        !Number.isSafeInteger(value) ||
        value <= 0
    ) {
        throw new Error('Invalid payment amount.');
    }

    return value;
}
