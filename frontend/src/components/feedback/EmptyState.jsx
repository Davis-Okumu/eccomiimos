import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';

import './Feedback.css';

export default function EmptyState({
    icon: Icon = Search,
    title = 'Nothing to display yet.',
    description,
    actionLabel,
    actionTo,
    onAction,
}) {
    return (
        <div className="site-feedback">
            <div className="site-feedback__icon">
                <Icon size={32} strokeWidth={1.5} />
            </div>

            <h2>{title}</h2>

            {description && <p>{description}</p>}

            {actionLabel && actionTo ? (
                <Link
                    to={actionTo}
                    className="button button--primary"
                >
                    {actionLabel}
                </Link>
            ) : actionLabel && typeof onAction === 'function' ? (
                <button
                    type="button"
                    className="button button--primary"
                    onClick={onAction}
                >
                    {actionLabel}
                </button>
            ) : null}
        </div>
    );
}
