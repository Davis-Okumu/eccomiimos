import {
    LayoutDashboard,
    UserRound,
    Heart,
    MessageSquare,
    CalendarDays,
    Building2,
    ClipboardList,
    Receipt,
    Wallet,
    FolderOpen,
    Bell,
} from 'lucide-react';

export const accountNavigation = [
    {
        label: 'Overview',
        path: '/account',
        icon: LayoutDashboard,
    },
    {
        label: 'My profile',
        path: '/account/profile',
        icon: UserRound,
    },
    {
        label: 'Saved properties',
        path: '/account/favourites',
        icon: Heart,
    },
    {
        label: 'Enquiries',
        path: '/account/enquiries',
        icon: MessageSquare,
    },
    {
        label: 'Appointments',
        path: '/account/appointments',
        icon: CalendarDays,
    },
    {
        label: 'My projects',
        path: '/account/projects',
        icon: Building2,
    },
    {
        label: 'Quotations',
        path: '/account/quotations',
        icon: ClipboardList,
    },
    {
        label: 'Invoices',
        path: '/account/invoices',
        icon: Receipt,
    },
    {
        label: 'Payments',
        path: '/account/payments',
        icon: Wallet,
    },
    {
        label: 'Documents',
        path: '/account/documents',
        icon: FolderOpen,
    },
    {
        label: 'Notifications',
        path: '/account/notifications',
        icon: Bell,
    },
];
