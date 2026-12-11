import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

import './MetricCard.css';

export default function MetricCard({
    icon: Icon,
    title,
    value = null,
    description,
    to,
}) {
    return (
        <Link to={to} className="admin-metric-card">
            <div className="admin-metric-card__top">
                <div className="admin-metric-card__icon">
                    <Icon size={21} strokeWidth={1.6} />
                </div>

                <ArrowUpRight
                    size={16}
                    className="admin-metric-card__arrow"
                />
            </div>

            <span className="admin-metric-card__title">
                {title}
            </span>

            <strong className="admin-metric-card__value">
                {value ?? '—'}
            </strong>

            <span className="admin-metric-card__description">
                {description}
            </span>
        </Link>
    );
}
