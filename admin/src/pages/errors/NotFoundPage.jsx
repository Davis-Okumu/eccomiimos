import { Link } from 'react-router-dom';
import { SearchX } from 'lucide-react';

import EmptyState from '../../components/feedback/EmptyState.jsx';

export default function NotFoundPage() {
    return (
        <section className="admin-card">
            <EmptyState
                icon={SearchX}
                title="Administration page not found"
                description="The requested workspace page does not exist."
            >
                <Link
                    to="/"
                    className="admin-button admin-button--primary"
                >
                    Return to dashboard
                </Link>
            </EmptyState>
        </section>
    );
}
