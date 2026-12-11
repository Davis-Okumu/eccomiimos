export const PROJECT_STATUS = Object.freeze({
    PROPOSED: 'proposed',
    PLANNING: 'planning',
    UPCOMING: 'upcoming',
    ONGOING: 'ongoing',
    ON_HOLD: 'on_hold',
    COMPLETED: 'completed',
    CANCELLED: 'cancelled',
    ARCHIVED: 'archived',
});

export const PROJECT_CATEGORY = Object.freeze({
    RESIDENTIAL: 'residential',
    COMMERCIAL: 'commercial',
    RENOVATION: 'renovation',
    INFRASTRUCTURE: 'infrastructure',
    MIXED_USE: 'mixed_use',
    OTHER: 'other',
});

export const PROJECT_PRIORITY = Object.freeze({
    LOW: 'low',
    NORMAL: 'normal',
    HIGH: 'high',
    URGENT: 'urgent',
});

export const PROJECT_PHASE = Object.freeze({
    INITIATION: 'initiation',
    DESIGN: 'design',
    APPROVALS: 'approvals',
    PROCUREMENT: 'procurement',
    SITE_PREPARATION: 'site_preparation',
    CONSTRUCTION: 'construction',
    FINISHING: 'finishing',
    INSPECTION: 'inspection',
    HANDOVER: 'handover',
    DEFECTS_LIABILITY: 'defects_liability',
    CLOSED: 'closed',
});

export const MILESTONE_STATUS = Object.freeze({
    PENDING: 'pending',
    IN_PROGRESS: 'in_progress',
    UNDER_REVIEW: 'under_review',
    COMPLETED: 'completed',
    BLOCKED: 'blocked',
    CANCELLED: 'cancelled',
});

export const TASK_STATUS = Object.freeze({
    TODO: 'todo',
    IN_PROGRESS: 'in_progress',
    UNDER_REVIEW: 'under_review',
    BLOCKED: 'blocked',
    COMPLETED: 'completed',
    CANCELLED: 'cancelled',
});

export const PROJECT_UPDATE_TYPE = Object.freeze({
    PROGRESS: 'progress',
    SITE_REPORT: 'site_report',
    MILESTONE: 'milestone',
    DELAY: 'delay',
    ISSUE: 'issue',
    ANNOUNCEMENT: 'announcement',
    HANDOVER: 'handover',
});

export const PROJECT_STATUS_TRANSITIONS = Object.freeze({
    proposed: Object.freeze([
        'planning',
        'cancelled',
    ]),

    planning: Object.freeze([
        'upcoming',
        'on_hold',
        'cancelled',
    ]),

    upcoming: Object.freeze([
        'ongoing',
        'on_hold',
        'cancelled',
    ]),

    ongoing: Object.freeze([
        'on_hold',
        'completed',
        'cancelled',
    ]),

    on_hold: Object.freeze([
        'planning',
        'upcoming',
        'ongoing',
        'cancelled',
    ]),

    completed: Object.freeze(['archived']),
    cancelled: Object.freeze(['archived']),
    archived: Object.freeze([]),
});
