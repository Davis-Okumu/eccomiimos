import { AlertCircle, RefreshCw } from 'lucide-react';

import './Feedback.css';

export default function ErrorState({
    title = 'Something went wrong.',
    description = 'Please try again in a moment.',
    onRetry,
}) {
    return (
        <div className="site-feedback" role="alert">
            <div className="site-feedback__icon">
                <AlertCircle size={32} strokeWidth={1.5} />
            </div>

            <h2>{title}</h2>
            <p>{description}</p>

            {typeof onRetry === 'function' && (
                <button
                    type="button"
                    className="button button--primary"
                    onClick={onRetry}
                >
                    <RefreshCw size={17} />
                    Try again
                </button>
            )}
        </div>
    );
}
