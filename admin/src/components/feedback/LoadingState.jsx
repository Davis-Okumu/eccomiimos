import './Feedback.css';

export default function LoadingState({
    title = 'Loading information...',
}) {
    return (
        <div
            className="admin-feedback"
            role="status"
            aria-busy="true"
        >
            <div className="admin-feedback__spinner" />
            <p>{title}</p>
        </div>
    );
}
