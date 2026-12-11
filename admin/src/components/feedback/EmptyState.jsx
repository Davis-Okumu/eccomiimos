import { Inbox } from 'lucide-react';

import './Feedback.css';

export default function EmptyState({
    icon: Icon = Inbox,
    title = 'No records available',
    description = 'Records will appear when they become available.',
    children,
}) {
    return (
        <div className="admin-feedback">
            <div className="admin-feedback__icon">
                <Icon size={29} strokeWidth={1.5} />
            </div>

            <h3>{title}</h3>
            <p>{description}</p>

            {children}
        </div>
    );
}
