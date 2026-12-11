export const STORAGE_PROVIDER = Object.freeze({
    LOCAL: 'local',
    S3: 's3',
});

export const STORAGE_VISIBILITY = Object.freeze({
    PRIVATE: 'private',
    PUBLIC: 'public',
});

export const STORAGE_NAMESPACE = Object.freeze({
    PROPERTIES: 'properties',
    PROJECTS: 'projects',
    CLIENTS: 'clients',
    DOCUMENTS: 'documents',
    CONTRACTS: 'contracts',
    QUOTATIONS: 'quotations',
    INVOICES: 'invoices',
    PAYMENTS: 'payments',
    EXPENSES: 'expenses',
    PROCUREMENT: 'procurement',
    CONTENT: 'content',
    MEDIA: 'media',
    TEMP: 'temp',
});

export const STORAGE_OBJECT_STATUS = Object.freeze({
    PENDING: 'pending',
    READY: 'ready',
    FAILED: 'failed',
    DELETED: 'deleted',
});

export const BYTES_PER_KILOBYTE = 1024;

export const BYTES_PER_MEGABYTE = 1024 * 1024;
