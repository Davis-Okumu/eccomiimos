export const HTTP_STATUS = Object.freeze({
    OK: 200,
    CREATED: 201,
    ACCEPTED: 202,
    NO_CONTENT: 204,

    BAD_REQUEST: 400,
    UNAUTHORIZED: 401,
    FORBIDDEN: 403,
    NOT_FOUND: 404,
    METHOD_NOT_ALLOWED: 405,
    CONFLICT: 409,
    GONE: 410,
    PAYLOAD_TOO_LARGE: 413,
    UNSUPPORTED_MEDIA_TYPE: 415,
    UNPROCESSABLE_ENTITY: 422,
    TOO_MANY_REQUESTS: 429,

    INTERNAL_SERVER_ERROR: 500,
    NOT_IMPLEMENTED: 501,
    BAD_GATEWAY: 502,
    SERVICE_UNAVAILABLE: 503,
    GATEWAY_TIMEOUT: 504,
});

export const HTTP_METHOD = Object.freeze({
    GET: 'GET',
    POST: 'POST',
    PUT: 'PUT',
    PATCH: 'PATCH',
    DELETE: 'DELETE',
    OPTIONS: 'OPTIONS',
    HEAD: 'HEAD',
});

export const SAFE_HTTP_METHODS = Object.freeze([
    HTTP_METHOD.GET,
    HTTP_METHOD.HEAD,
    HTTP_METHOD.OPTIONS,
]);

export const HTTP_HEADERS = Object.freeze({
    AUTHORIZATION: 'authorization',
    CONTENT_TYPE: 'content-type',
    REQUEST_ID: 'x-request-id',
    CORRELATION_ID: 'x-correlation-id',
    CSRF_TOKEN: 'x-csrf-token',
    IDEMPOTENCY_KEY: 'idempotency-key',
    RETRY_AFTER: 'retry-after',
});

export const CONTENT_TYPES = Object.freeze({
    JSON: 'application/json',
    PDF: 'application/pdf',
    MULTIPART: 'multipart/form-data',
    FORM: 'application/x-www-form-urlencoded',
    TEXT: 'text/plain',
});
