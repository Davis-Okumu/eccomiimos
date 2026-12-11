import {
    LayoutDashboard,
    House,
    MapPin,
    Tags,
    ListChecks,
    HardHat,
    Building2,
    Users,
    Mail,
    CalendarDays,
    ClipboardList,
    Receipt,
    Wallet,
    FileText,
    Images,
    Newspaper,
    PanelsTopLeft,
    MessageSquare,
    CircleHelp,
    ShieldCheck,
    Settings,
    FolderLock,
    Bell,
} from 'lucide-react';

export const navigationGroups = [
    {
        title: 'Workspace',
        items: [
            {
                label: 'Dashboard',
                path: '/',
                icon: LayoutDashboard,
            },
            {
                label: 'My notification inbox',
                path: '/notification-inbox',
                icon: Bell,
            },
        ],
    },
    {
        title: 'Real estate',
        items: [
            {
                label: 'Properties',
                path: '/properties',
                icon: House,
            },
            {
                label: 'Property categories',
                path: '/property-categories',
                icon: Tags,
            },
            {
                label: 'Locations',
                path: '/locations',
                icon: MapPin,
            },
            {
                label: 'Amenities',
                path: '/amenities',
                icon: ListChecks,
            },
        ],
    },
    {
        title: 'Construction',
        items: [
            {
                label: 'Services',
                path: '/construction-services',
                icon: HardHat,
            },
            {
                label: 'Service categories',
                path: '/service-categories',
                icon: Tags,
            },
            {
                label: 'Projects',
                path: '/projects',
                icon: Building2,
            },
            {
                label: 'Project milestones',
                path: '/project-milestones',
                icon: ListChecks,
            },
            {
                label: 'Construction requests',
                path: '/construction-requests',
                icon: ClipboardList,
            },
        ],
    },
    {
        title: 'Customer relations',
        items: [
            {
                label: 'Customers',
                path: '/customers',
                icon: Users,
            },
            {
                label: 'Leads',
                path: '/leads',
                icon: Users,
            },
            {
                label: 'Enquiries',
                path: '/enquiries',
                icon: Mail,
            },
            {
                label: 'Appointments',
                path: '/appointments',
                icon: CalendarDays,
            },
            {
                label: 'Quotations',
                path: '/quotations',
                icon: ClipboardList,
            },
        ],
    },
    {
        title: 'Finance',
        items: [
            {
                label: 'Property sales',
                path: '/sales',
                icon: FileText,
            },
            {
                label: 'Invoices',
                path: '/invoices',
                icon: Receipt,
            },
            {
                label: 'Payments',
                path: '/payments',
                icon: Wallet,
            },
            {
                label: 'Refunds',
                path: '/refunds',
                icon: Wallet,
            },
            {
                label: 'Documents',
                path: '/documents',
                icon: FolderLock,
            },
        ],
    },
    {
        title: 'Website management',
        items: [
            {
                label: 'Media library',
                path: '/media',
                icon: Images,
            },
            {
                label: 'Blog articles',
                path: '/blog',
                icon: Newspaper,
            },
            {
                label: 'Blog categories',
                path: '/blog-categories',
                icon: Tags,
            },
            {
                label: 'Website pages',
                path: '/pages',
                icon: PanelsTopLeft,
            },
            {
                label: 'Homepage sections',
                path: '/homepage',
                icon: PanelsTopLeft,
            },
            {
                label: 'Testimonials',
                path: '/testimonials',
                icon: MessageSquare,
            },
            {
                label: 'FAQs',
                path: '/faqs',
                icon: CircleHelp,
            },
        ],
    },
    {
        title: 'Marketing & communications',
        items: [
            {
                label: 'Marketing overview',
                path: '/marketing',
                icon: LayoutDashboard,
            },
            {
                label: 'Campaigns',
                path: '/campaigns',
                icon: Mail,
            },
            {
                label: 'Newsletters',
                path: '/newsletters',
                icon: Newspaper,
            },
            {
                label: 'Subscribers',
                path: '/subscribers',
                icon: Users,
            },
            {
                label: 'Audience segments',
                path: '/audience-segments',
                icon: Tags,
            },
            {
                label: 'Email templates',
                path: '/email-templates',
                icon: FileText,
            },
            {
                label: 'Notifications',
                path: '/notifications',
                icon: MessageSquare,
            },
            {
                label: 'Delivery logs',
                path: '/delivery-logs',
                icon: ClipboardList,
            },
            {
                label: 'Suppressions',
                path: '/suppressions',
                icon: ShieldCheck,
            },
            {
                label: 'Campaign analytics',
                path: '/campaign-analytics',
                icon: ListChecks,
            },
        ],
    },
    {
        title: 'Administration',
        items: [
            {
                label: 'Administrators',
                path: '/administrators',
                icon: ShieldCheck,
            },
            {
                label: 'Roles',
                path: '/roles',
                icon: Users,
            },
            {
                label: 'Permissions',
                path: '/permissions',
                icon: ShieldCheck,
            },
            {
                label: 'Security center',
                path: '/security',
                icon: ShieldCheck,
            },
            {
                label: 'Audit logs',
                path: '/audit-logs',
                icon: FileText,
            },
            {
                label: 'Settings',
                path: '/settings',
                icon: Settings,
            },
            {
                label: 'Integrations',
                path: '/integrations',
                icon: Settings,
            },
            {
                label: 'System information',
                path: '/system',
                icon: CircleHelp,
            },
        ],
    },
];

export const navigationItems =
    navigationGroups.flatMap(group => group.items);

export function findNavigationItem(pathname) {
    return navigationItems
        .filter(item =>
            item.path === '/'
                ? pathname === '/'
                : pathname === item.path ||
                  pathname.startsWith(`${item.path}/`),
        )
        .sort((a, b) => b.path.length - a.path.length)[0];
}
