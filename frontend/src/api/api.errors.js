export class ApplicationApiError extends Error {
    constructor(message, options = {}) {
        super(message);

        this.name = 'ApplicationApiError';
        this.status = options.status ?? null;
        this.code = options.code ?? 'REQUEST_FAILED';
        this.fieldErrors = options.fieldErrors ?? {};
        this.retryable = options.retryable ?? false;
    }
}

export function normalizeApiError(error) {
    if (error instanceof ApplicationApiError) {
        return error;
    }

    if (
        error?.code === 'ERR_CANCELED' ||
        error?.name === 'AbortError'
    ) {
        return new ApplicationApiError(
            'The request was cancelled.',
            { code: 'REQUEST_CANCELLED' },
        );
    }

    const status = error?.response?.status ?? null;

    const messages = {
        400: 'The request could not be processed.',
        401: 'Please sign in to continue.',
        403: 'You do not have permission to perform this action.',
        404: 'The requested information could not be found.',
        409: 'The information has changed. Please refresh and try again.',
        422: 'Please review the information you entered.',
        429: 'Too many requests. Please try again later.',
    };

    if (status === null) {
        return new ApplicationApiError(
            'The service could not be reached. Please check your connection.',
            {
                code: 'NETWORK_ERROR',
                retryable: true,
            },
        );
    }

    return new ApplicationApiError(
        messages[status] ||
            'The service is temporarily unavailable.',
        {
            status,
            code: `HTTP_${status}`,
            retryable: status >= 500 || status === 429,
        },
    );
}
