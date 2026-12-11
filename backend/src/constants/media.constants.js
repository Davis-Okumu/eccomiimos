export const MEDIA_TYPE = Object.freeze({
    IMAGE: 'image',
    VIDEO: 'video',
    DOCUMENT: 'document',
    AUDIO: 'audio',
    OTHER: 'other',
});

export const MEDIA_STATUS = Object.freeze({
    PENDING: 'pending',
    PROCESSING: 'processing',
    READY: 'ready',
    FAILED: 'failed',
    ARCHIVED: 'archived',
});

export const MEDIA_VISIBILITY = Object.freeze({
    PUBLIC: 'public',
    PRIVATE: 'private',
});

export const IMAGE_MIME_TYPES = Object.freeze([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/avif',
]);

export const DOCUMENT_MIME_TYPES = Object.freeze([
    'application/pdf',
    'text/plain',
    'text/csv',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

export const VIDEO_MIME_TYPES = Object.freeze([
    'video/mp4',
    'video/webm',
]);

export const IMAGE_VARIANTS = Object.freeze({
    THUMBNAIL: 'thumbnail',
    SMALL: 'small',
    MEDIUM: 'medium',
    LARGE: 'large',
    ORIGINAL: 'original',
});

export const IMAGE_VARIANT_WIDTHS = Object.freeze({
    thumbnail: 240,
    small: 480,
    medium: 960,
    large: 1920,
});
