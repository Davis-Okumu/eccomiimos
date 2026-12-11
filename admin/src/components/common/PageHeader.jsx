import './PageHeader.css';

export default function PageHeader({
    eyebrow,
    title,
    description,
    children,
}) {
    return (
        <div className="admin-page-header">
            <div className="admin-page-header__content">
                {eyebrow && (
                    <span>{eyebrow}</span>
                )}

                <h1>{title}</h1>

                {description && (
                    <p>{description}</p>
                )}
            </div>

            {children && (
                <div className="admin-page-header__actions">
                    {children}
                </div>
            )}
        </div>
    );
}
