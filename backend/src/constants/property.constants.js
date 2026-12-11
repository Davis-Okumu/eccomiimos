export const PROPERTY_STATUS = Object.freeze({
    DRAFT: 'draft',
    AVAILABLE: 'available',
    UNDER_OFFER: 'under_offer',
    RESERVED: 'reserved',
    SOLD: 'sold',
    ARCHIVED: 'archived',
});

export const PROPERTY_CATEGORY = Object.freeze({
    RESIDENTIAL: 'residential',
    COMMERCIAL: 'commercial',
    LAND: 'land',
    MIXED_USE: 'mixed_use',
});

export const PROPERTY_TYPE_CODES = Object.freeze({
    APARTMENT: 'apartment',
    HOUSE: 'house',
    VILLA: 'villa',
    TOWNHOUSE: 'townhouse',
    MAISONETTE: 'maisonette',
    OFFICE: 'office',
    RETAIL: 'retail',
    WAREHOUSE: 'warehouse',
    RESIDENTIAL_PLOT: 'residential_plot',
    AGRICULTURAL_LAND: 'agricultural_land',
    DEVELOPMENT_LAND: 'development_land',
    COMMERCIAL_PLOT: 'commercial_plot',
});

export const PROPERTY_CONDITION = Object.freeze({
    NEW: 'new',
    GOOD: 'good',
    RENOVATED: 'renovated',
    UNDER_CONSTRUCTION: 'under_construction',
    NEEDS_RENOVATION: 'needs_renovation',
});

export const PROPERTY_TENURE = Object.freeze({
    FREEHOLD: 'freehold',
    LEASEHOLD: 'leasehold',
    OTHER: 'other',
    UNKNOWN: 'unknown',
});

export const PROPERTY_AREA_UNIT = Object.freeze({
    SQUARE_METRE: 'sqm',
    SQUARE_FOOT: 'sqft',
    ACRE: 'acre',
    HECTARE: 'hectare',
});

export const PROPERTY_PRICE_DISPLAY = Object.freeze({
    FIXED: 'fixed',
    NEGOTIABLE: 'negotiable',
    ON_REQUEST: 'on_request',
    FROM: 'from',
});

export const PROPERTY_MEDIA_TYPE = Object.freeze({
    IMAGE: 'image',
    VIDEO: 'video',
    FLOOR_PLAN: 'floor_plan',
    VIRTUAL_TOUR: 'virtual_tour',
    BROCHURE: 'brochure',
});

export const PROPERTY_STATUS_TRANSITIONS = Object.freeze({
    draft: Object.freeze(['available', 'archived']),

    available: Object.freeze([
        'under_offer',
        'reserved',
        'archived',
    ]),

    under_offer: Object.freeze([
        'available',
        'reserved',
        'archived',
    ]),

    reserved: Object.freeze([
        'available',
        'sold',
    ]),

    sold: Object.freeze(['archived']),

    archived: Object.freeze(['draft']),
});

export const PROPERTY_SORT_FIELDS = Object.freeze([
    'created_at',
    'published_at',
    'updated_at',
    'price',
    'title',
    'area',
]);
