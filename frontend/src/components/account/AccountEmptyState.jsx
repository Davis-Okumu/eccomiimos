import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

import './AccountEmptyState.css';

export default function AccountEmptyState({
    icon: Icon,
    title,
    description,
    actionLabel,
    actionTo,
}) {
    return (
        <div className="account-empty">
            <div className="account-empty__icon">
                <Icon size={30} strokeWidth={1.4} />
            </div>

            <h3>{title}</h3>
            <p>{description}</p>

            {actionLabel && actionTo && (
                <Link to={actionTo}>
                    {actionLabel}
                    <ArrowUpRight size={16} />
                </Link>
            )}
        </div>
    );
}
