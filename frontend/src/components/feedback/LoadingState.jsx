import './Feedback.css';

export default function LoadingState({
    title = 'Loading information',
    description = 'Please wait a moment.',
    fullPage = false,
}) {
    return (
        <div
            className={
                `site-feedback site-feedback--loading ${
                    fullPage ? 'site-feedback--full' : ''
                }`
            }
            role="status"
            aria-live="polite"
            aria-busy="true"
        >
            <div
                className="site-feedback__spinner"
                aria-hidden="true"
            />

            <h2>{title}</h2>
            <p>{description}</p>
        </div>
    );
}
