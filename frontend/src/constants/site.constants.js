export const SITE_NAME = 'ECCOMIIMOS';

export const SITE_TAGLINE =
    'Exceptional Properties. Enduring Foundations.';

export const SITE_DESCRIPTION =
    'Real estate and construction solutions built around your vision.';

export const MAIN_NAVIGATION = Object.freeze([
    { label: 'Home', path: '/' },
    { label: 'Properties', path: '/properties' },
    { label: 'Construction', path: '/construction' },
    { label: 'Projects', path: '/projects' },
    { label: 'About Us', path: '/about' },
    { label: 'Insights', path: '/blog' },
    { label: 'Contact', path: '/contact' },
]);

export const LEGAL_NAVIGATION = Object.freeze([
    {
        label: 'Privacy Policy',
        path: '/privacy-policy',
    },
    {
        label: 'Terms and Conditions',
        path: '/terms-and-conditions',
    },
    {
        label: 'Cookie Policy',
        path: '/cookie-policy',
    },
]);

export const PROPERTY_CATEGORIES = Object.freeze([
    {
        label: 'Houses',
        value: 'house',
    },
    {
        label: 'Apartments',
        value: 'apartment',
    },
    {
        label: 'Commercial',
        value: 'commercial',
    },
    {
        label: 'Land and Plots',
        value: 'land',
    },
]);
