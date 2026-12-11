export const marketingPaths = Object.freeze({
    '/marketing': 'overview',
    '/campaigns': 'campaigns',
    '/newsletters': 'newsletters',
    '/subscribers': 'subscribers',
    '/audience-segments': 'segments',
    '/email-templates': 'templates',
    '/notifications': 'notifications',
    '/delivery-logs': 'deliveries',
    '/suppressions': 'suppressions',
    '/campaign-analytics': 'analytics',
});

export const marketingNavigation = [
    ['Marketing overview', '/marketing'],
    ['Campaigns', '/campaigns'],
    ['Newsletters', '/newsletters'],
    ['Subscribers', '/subscribers'],
    ['Audience segments', '/audience-segments'],
    ['Email templates', '/email-templates'],
    ['Notifications', '/notifications'],
    ['Delivery logs', '/delivery-logs'],
    ['Consent & suppressions', '/suppressions'],
    ['Campaign analytics', '/campaign-analytics'],
];

export const campaignStatuses = [
    'draft',
    'scheduled',
    'completed',
    'cancelled',
];

export const blockTypes = [
    ['heading', 'Heading'],
    ['text', 'Paragraph'],
    ['image', 'Image'],
    ['button', 'Call to action'],
    ['divider', 'Divider'],
];

export const audienceTypes = [
    ['confirmed_subscribers', 'All eligible subscribers'],
    ['property_interest', 'Property interests - preview'],
    ['construction_interest', 'Construction interests - preview'],
];

export const marketingCapabilities = Object.freeze({
    liveApi: false,
    liveDispatch: false,
    liveScheduling: false,
    liveConsentMutation: false,
    liveSuppressionRelease: false,
    liveTemplateActivation: false,
    customAudienceBackendSupported: false,
});