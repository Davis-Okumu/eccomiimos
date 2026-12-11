const photo = (id, width = 1600) =>
    `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&q=82`;

export const companyImages = {
    about: photo('photo-1487958449943-2429e8be8625'),
    interior: photo('photo-1600210492486-724fe5c67fb0'),
    building: photo('photo-1600596542815-ffad4c1539a9'),
    construction: photo('photo-1541888946425-d81bb19240f5'),
    contact: photo('photo-1503387762-592deb58ef4e'),
};

export const companyInformation = {
    name: 'ECCOMIIMOS',
    country: 'Kenya',
    email: null,
    phone: null,
    address: null,
    officeHours: null,
    socialLinks: [],
};

export const companyValues = [
    {
        icon: 'quality',
        title: 'Quality',
        description:
            'Attention to detail, considered materials and practical design decisions.',
    },
    {
        icon: 'integrity',
        title: 'Integrity',
        description:
            'Clear communication and responsible representation of information.',
    },
    {
        icon: 'purpose',
        title: 'Purpose',
        description:
            'Solutions shaped around the intended use of each property or project.',
    },
    {
        icon: 'people',
        title: 'People',
        description:
            'Understanding individual requirements and supporting informed decisions.',
    },
];

export const companyApproach = [
    {
        number: '01',
        title: 'Understand',
        description:
            'Begin by understanding your requirements, priorities and objectives.',
    },
    {
        number: '02',
        title: 'Explore',
        description:
            'Consider suitable property or construction possibilities.',
    },
    {
        number: '03',
        title: 'Coordinate',
        description:
            'Establish the agreed next steps, responsibilities and requirements.',
    },
    {
        number: '04',
        title: 'Deliver',
        description:
            'Work towards the agreed outcome through clear communication.',
    },
];
