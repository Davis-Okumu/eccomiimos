export function requirePublicId(value) {
    if (
        typeof value !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
    ) {
        throw new Error('Invalid financial record identifier.');
    }

    return value;
}

export function unwrapPaymentResponse(response) {
    if (
        !response ||
        response.success !== true ||
        !Object.prototype.hasOwnProperty.call(response, 'data')
    ) {
        throw new Error('Invalid financial API response.');
    }

    return response.data;
}

export function paymentListParams({
    page = 1,
    limit = 20,
} = {}) {
    if (
        !Number.isInteger(page) ||
        page < 1 ||
        page > 100000 ||
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 100
    ) {
        throw new Error('Invalid financial pagination.');
    }

    return { page, limit };
}

export function unwrapPaymentPage(response) {
    const items = unwrapPaymentResponse(response);
    const pagination = response.metadata?.pagination;

    if (
        !Array.isArray(items) ||
        !pagination ||
        !Number.isSafeInteger(pagination.page) ||
        pagination.page < 1 ||
        !Number.isSafeInteger(pagination.limit) ||
        pagination.limit < 1 ||
        pagination.limit > 100 ||
        !Number.isSafeInteger(pagination.total) ||
        pagination.total < 0 ||
        items.length > pagination.limit ||
        items.length > pagination.total
    ) {
        throw new Error('Invalid financial collection.');
    }

    return {
        items,
        pagination: {
            page: pagination.page,
            limit: pagination.limit,
            total: pagination.total,
            totalPages: Math.ceil(
                pagination.total / pagination.limit
            ),
        },
    };
}

export function requireMinorAmount(value) {
    if (!Number.isSafeInteger(value) || value <= 0) {
        throw new Error('Invalid payment amount.');
    }

    return value;
}

export function requireIdempotencyKey(value) {
    if (
        typeof value !== 'string' ||
        !/^[A-Za-z0-9_-]{16,100}$/.test(value)
    ) {
        throw new Error('Invalid operation identifier.');
    }

    return value;
}