export const APPOINTMENT_TYPE = Object.freeze({
    PROPERTY_VIEWING: 'property_viewing',
    CONSULTATION: 'consultation',
    SITE_VISIT: 'site_visit',
    PROJECT_MEETING: 'project_meeting',
    CONTRACT_MEETING: 'contract_meeting',
    HANDOVER: 'handover',
    OTHER: 'other',
});

export const APPOINTMENT_STATUS = Object.freeze({
    REQUESTED: 'requested',
    CONFIRMED: 'confirmed',
    RESCHEDULED: 'rescheduled',
    IN_PROGRESS: 'in_progress',
    COMPLETED: 'completed',
    CANCELLED: 'cancelled',
    NO_SHOW: 'no_show',
    REJECTED: 'rejected',
});

export const APPOINTMENT_MODE = Object.freeze({
    IN_PERSON: 'in_person',
    PHONE: 'phone',
    VIDEO: 'video',
});

export const APPOINTMENT_PARTICIPANT_STATUS = Object.freeze({
    INVITED: 'invited',
    ACCEPTED: 'accepted',
    DECLINED: 'declined',
    ATTENDED: 'attended',
    ABSENT: 'absent',
});
