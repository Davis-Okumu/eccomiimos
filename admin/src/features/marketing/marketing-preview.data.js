export const initialMarketingData = {
    templates: [
        {
            id: 'preview-template-1',
            name: 'Property showcase',
            subject: 'Discover exceptional properties',
            blocks: [
                {
                    id: 'block-1',
                    type: 'heading',
                    text: 'Exceptional properties. Lasting value.',
                },
                {
                    id: 'block-2',
                    type: 'text',
                    text: 'Explore our property portfolio and professional construction services.',
                },
                {
                    id: 'block-3',
                    type: 'divider',
                    text: '',
                },
            ],
        },
        {
            id: 'preview-template-2',
            name: 'Company newsletter',
            subject: 'The ECCOMIIMOS newsletter',
            blocks: [
                {
                    id: 'block-4',
                    type: 'heading',
                    text: 'Building a better tomorrow',
                },
                {
                    id: 'block-5',
                    type: 'text',
                    text: 'Discover company news, development updates and industry insights.',
                },
            ],
        },
    ],

    campaigns: [
        {
            id: 'preview-campaign-1',
            name: 'Residential property showcase',
            kind: 'campaign',
            templateId: 'preview-template-1',
            audience: 'confirmed_subscribers',
            status: 'draft',
            scheduledAt: '',
        },
        {
            id: 'preview-campaign-2',
            name: 'Monthly company newsletter',
            kind: 'newsletter',
            templateId: 'preview-template-2',
            audience: 'confirmed_subscribers',
            status: 'completed',
            scheduledAt: '',
        },
    ],

    subscribers: [
        {
            id: 'subscriber-1',
            name: 'Preview Subscriber A',
            email: 'subscriber-a@example.invalid',
            status: 'confirmed',
            consent: true,
            interest: 'property',
        },
        {
            id: 'subscriber-2',
            name: 'Preview Subscriber B',
            email: 'subscriber-b@example.invalid',
            status: 'confirmed',
            consent: true,
            interest: 'construction',
        },
        {
            id: 'subscriber-3',
            name: 'Preview Subscriber C',
            email: 'subscriber-c@example.invalid',
            status: 'pending',
            consent: false,
            interest: 'property',
        },
        {
            id: 'subscriber-4',
            name: 'Preview Subscriber D',
            email: 'subscriber-d@example.invalid',
            status: 'unsubscribed',
            consent: false,
            interest: 'property',
        },
    ],

    suppressions: [
        {
            id: 'suppression-1',
            subscriberId: 'subscriber-4',
            reason: 'Consent withdrawn',
            active: true,
        },
    ],

    notifications: [
        {
            id: 'notification-1',
            title: 'Marketing workspace prepared',
            message: 'The preview campaign composer is available.',
            read: false,
        },
        {
            id: 'notification-2',
            title: 'Delivery activation restricted',
            message: 'Live communications require backend verification.',
            read: false,
        },
    ],

    deliveries: [
        {
            id: 'delivery-1',
            campaignId: 'preview-campaign-2',
            recipient: 'subscriber-a@example.invalid',
            status: 'delivered',
            attempts: 1,
            opened: true,
            clicked: false,
        },
        {
            id: 'delivery-2',
            campaignId: 'preview-campaign-2',
            recipient: 'subscriber-b@example.invalid',
            status: 'delivered',
            attempts: 1,
            opened: true,
            clicked: true,
        },
    ],
};