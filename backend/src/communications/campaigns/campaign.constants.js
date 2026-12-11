export const CAMPAIGN_STATUS = Object.freeze({
    DRAFT: 'draft',
    SCHEDULED: 'scheduled',
    PROCESSING: 'processing',
    COMPLETED: 'completed',
    CANCELLED: 'cancelled',
    FAILED: 'failed',
});

export const CAMPAIGN_RECIPIENT_STATUS = Object.freeze({
    PENDING: 'pending',
    EXCLUDED: 'excluded',
    QUEUED: 'queued',
    ACCEPTED: 'accepted',
    DELIVERED: 'delivered',
    FAILED: 'failed',
    CANCELLED: 'cancelled',
    UNCERTAIN: 'uncertain',
});

export const CAMPAIGN_AUDIENCE_TYPE = Object.freeze({
    CONFIRMED_SUBSCRIBERS: 'confirmed_subscribers',
});

export const CAMPAIGN_LIMITS = Object.freeze({
    maximumNameLength: 255,
    maximumAudienceBatchSize: 100,
    defaultAudienceBatchSize: 50,
    minimumScheduleDelaySeconds: 300,
    maximumScheduleDays: 365,
});

export const CAMPAIGN_ACTIVATION = Object.freeze({
    adminManagementEnabled: false,
    schedulingEnabled: false,
    audienceEnrollmentEnabled: false,
    deliveryEnabled: false,
    workerEnabled: false,
});
