import './AdminRouteLoading.css';

export default function AdminRouteLoading() {
    return (
        <section
            className="admin-route-loading"
            role="status"
            aria-live="polite"
            aria-busy="true"
        >
            <div className="admin-route-loading-heading">
                <span className="admin-route-spinner" />

                <div>
                    <strong>Loading workspace</strong>
                    <p>Preparing your administration tools.</p>
                </div>
            </div>

            <div
                className="admin-route-skeleton-hero"
                aria-hidden="true"
            />

            <div
                className="admin-route-skeleton-grid"
                aria-hidden="true"
            >
                {Array.from({ length: 4 }, (_, index) => (
                    <div key={index} />
                ))}
            </div>

            <div
                className="admin-route-skeleton-panel"
                aria-hidden="true"
            >
                {Array.from({ length: 5 }, (_, index) => (
                    <span key={index} />
                ))}
            </div>
        </section>
    );
}