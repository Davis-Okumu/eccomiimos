function createEnvelope(res, data, metadata) {
    const requestId = res.getHeader('X-Request-ID');

    return {
        success: true,
        data,
        ...(metadata === undefined ? {} : { metadata }),
        timestamp: new Date().toISOString(),
        ...(requestId ? { requestId } : {}),
    };
}

export function sendSuccess(
    res,
    data = null,
    {
        statusCode = 200,
        metadata,
    } = {},
) {
    return res.status(statusCode).json(
        createEnvelope(res, data, metadata),
    );
}

export function sendCreated(res, data, location) {
    if (location) {
        if (
            typeof location !== 'string' ||
            !location.startsWith('/') ||
            location.startsWith('//') ||
            /[\r\n\\]/.test(location)
        ) {
            throw new TypeError('Invalid resource location.');
        }

        res.setHeader('Location', location);
    }

    return sendSuccess(res, data, {
        statusCode: 201,
    });
}

export function sendAccepted(res, data = null) {
    return sendSuccess(res, data, {
        statusCode: 202,
    });
}

export function sendNoContent(res) {
    return res.status(204).end();
}

export function sendPaginated(res, items, pagination) {
    if (!Array.isArray(items)) {
        throw new TypeError('Paginated data must be an array.');
    }

    return sendSuccess(res, items, {
        metadata: {
            pagination,
        },
    });
}
