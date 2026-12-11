import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

import './AuthLayout.css';

export default function AuthLayout({
    eyebrow = 'Your personal space',
    title,
    description,
    children,
    footer,
}) {
    return (
        <section className="auth-layout">
            <aside className="auth-layout__visual">
                <div className="auth-layout__visual-content">
                    <span className="auth-layout__brand">
                        ECCOMIIMOS
                    </span>

                    <div>
                        <span className="auth-layout__eyebrow">
                            PROPERTY. CONSTRUCTION. POSSIBILITIES.
                        </span>

                        <h2>
                            Your vision.
                            <br />
                            Your next chapter.
                        </h2>

                        <p>
                            Discover exceptional spaces and manage
                            your property journey in one place.
                        </p>
                    </div>

                    <div className="auth-layout__visual-footer">
                        <ShieldCheck size={20} />
                        Your privacy matters.
                    </div>
                </div>
            </aside>

            <div className="auth-layout__main">
                <div className="auth-layout__content">
                    <Link to="/" className="auth-back-link">
                        <ArrowLeft size={17} />
                        Back to website
                    </Link>

                    <span className="eyebrow">{eyebrow}</span>

                    <h1>{title}</h1>

                    <p className="auth-layout__description">
                        {description}
                    </p>

                    {children}

                    {footer && (
                        <div className="auth-layout__footer">
                            {footer}
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}
