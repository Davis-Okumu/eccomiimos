import './AccountSection.css';

export default function AccountSection({
    title,
    description,
    action,
    children,
}) {
    return (
        <section className="account-section">
            <header className="account-section__heading">
                <div>
                    <h2>{title}</h2>
                    {description && <p>{description}</p>}
                </div>

                {action}
            </header>

            {children}
        </section>
    );
}
