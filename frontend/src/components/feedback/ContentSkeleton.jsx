import './Feedback.css';

export default function ContentSkeleton({
    count = 3,
}) {
    const safeCount = Math.min(
        12,
        Math.max(1, Number(count) || 3),
    );

    return (
        <div
            className="content-skeleton-grid"
            role="status"
            aria-busy="true"
            aria-label="Loading content"
        >
            {Array.from({ length: safeCount }, (_, index) => (
                <div
                    key={index}
                    className="content-skeleton"
                    aria-hidden="true"
                >
                    <div className="content-skeleton__image" />

                    <div className="content-skeleton__body">
                        <div className="content-skeleton__line content-skeleton__line--short" />
                        <div className="content-skeleton__line" />
                        <div className="content-skeleton__line content-skeleton__line--medium" />
                    </div>
                </div>
            ))}
        </div>
    );
}
