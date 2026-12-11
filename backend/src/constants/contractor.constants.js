export const CONTRACTOR_STATUS = Object.freeze({
    PENDING: 'pending',
    ACTIVE: 'active',
    INACTIVE: 'inactive',
    SUSPENDED: 'suspended',
    ARCHIVED: 'archived',
});

export const CONTRACTOR_TYPE = Object.freeze({
    GENERAL: 'general',
    SUBCONTRACTOR: 'subcontractor',
    SPECIALIST: 'specialist',
    CONSULTANT: 'consultant',
});

export const CONTRACTOR_TRADE = Object.freeze({
    GENERAL_CONSTRUCTION: 'general_construction',
    MASONRY: 'masonry',
    PLUMBING: 'plumbing',
    ELECTRICAL: 'electrical',
    CARPENTRY: 'carpentry',
    ROOFING: 'roofing',
    PAINTING: 'painting',
    FLOORING: 'flooring',
    LANDSCAPING: 'landscaping',
    STEEL_WORKS: 'steel_works',
    OTHER: 'other',
});

export const CONTRACTOR_ASSIGNMENT_STATUS = Object.freeze({
    PENDING: 'pending',
    ASSIGNED: 'assigned',
    IN_PROGRESS: 'in_progress',
    COMPLETED: 'completed',
    TERMINATED: 'terminated',
    CANCELLED: 'cancelled',
});
