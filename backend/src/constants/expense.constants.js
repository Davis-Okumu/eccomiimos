export const EXPENSE_STATUS = Object.freeze({
    DRAFT: 'draft',
    SUBMITTED: 'submitted',
    UNDER_REVIEW: 'under_review',
    APPROVED: 'approved',
    REJECTED: 'rejected',
    PAID: 'paid',
    CANCELLED: 'cancelled',
});

export const EXPENSE_CATEGORY = Object.freeze({
    MATERIALS: 'materials',
    LABOUR: 'labour',
    EQUIPMENT: 'equipment',
    TRANSPORT: 'transport',
    SUBCONTRACTORS: 'subcontractors',
    PERMITS: 'permits',
    PROFESSIONAL_FEES: 'professional_fees',
    UTILITIES: 'utilities',
    OFFICE: 'office',
    MARKETING: 'marketing',
    MAINTENANCE: 'maintenance',
    OTHER: 'other',
});

export const EXPENSE_PAYMENT_STATUS = Object.freeze({
    UNPAID: 'unpaid',
    PARTIALLY_PAID: 'partially_paid',
    PAID: 'paid',
});
