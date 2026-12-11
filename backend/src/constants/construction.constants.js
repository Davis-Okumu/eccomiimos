export const CONSTRUCTION_SERVICE_TYPE = Object.freeze({
    RESIDENTIAL: 'residential',
    COMMERCIAL: 'commercial',
    RENOVATION: 'renovation',
    ARCHITECTURAL_DESIGN: 'architectural_design',
    INTERIOR_DESIGN: 'interior_design',
    PROJECT_MANAGEMENT: 'project_management',
    CIVIL_WORKS: 'civil_works',
    DESIGN_AND_BUILD: 'design_and_build',
    CONSULTANCY: 'consultancy',
});

export const CONSTRUCTION_REQUEST_STATUS = Object.freeze({
    NEW: 'new',
    UNDER_REVIEW: 'under_review',
    CONTACTED: 'contacted',
    CONSULTATION_SCHEDULED: 'consultation_scheduled',
    SITE_VISIT_SCHEDULED: 'site_visit_scheduled',
    QUOTATION_PENDING: 'quotation_pending',
    QUOTATION_SENT: 'quotation_sent',
    ACCEPTED: 'accepted',
    REJECTED: 'rejected',
    CONVERTED: 'converted',
    CLOSED: 'closed',
});

export const LAND_OWNERSHIP_STATUS = Object.freeze({
    OWNED: 'owned',
    LEASED: 'leased',
    PURCHASE_PENDING: 'purchase_pending',
    NOT_ACQUIRED: 'not_acquired',
    OTHER: 'other',
});

export const CONSTRUCTION_START_PERIOD = Object.freeze({
    IMMEDIATELY: 'immediately',
    WITHIN_ONE_MONTH: 'within_one_month',
    ONE_TO_THREE_MONTHS: 'one_to_three_months',
    THREE_TO_SIX_MONTHS: 'three_to_six_months',
    SIX_MONTHS_OR_LATER: 'six_months_or_later',
    UNDECIDED: 'undecided',
});

export const CONSTRUCTION_DRAWING_STATUS = Object.freeze({
    NOT_AVAILABLE: 'not_available',
    CONCEPT_AVAILABLE: 'concept_available',
    IN_PROGRESS: 'in_progress',
    COMPLETED: 'completed',
    APPROVED: 'approved',
});
