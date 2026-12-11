import { Link } from 'react-router-dom';

import {
    ChevronRight,
    FileText,
    Info,
} from 'lucide-react';

import { legalDocuments } from '../../data/legal.data.js';
import { usePageTitle } from '../../hooks/usePageTitle.js';

import '../../styles/information.css';
import './LegalPage.css';

const navigation = [
    {
        key: 'privacy',
        title: 'Privacy Policy',
        path: '/privacy-policy',
    },
    {
        key: 'terms',
        title: 'Terms and Conditions',
        path: '/terms-and-conditions',
    },
    {
        key: 'cookies',
        title: 'Cookie Policy',
        path: '/cookie-policy',
    },
];

export default function LegalPage({ document }) {
    const content = legalDocuments[document];

    usePageTitle(content?.title || 'Legal information');

    if (!content) {
        return (
            <section className="info-section">
                <div className="container info-empty">
                    <h1>Document unavailable</h1>
                    <Link to="/">Return home</Link>
                </div>
            </section>
        );
    }

    return (
        <div className="legal-page">
            <header className="legal-header">
                <div className="container">
                    <nav
                        className="info-breadcrumb"
                        aria-label="Breadcrumb"
                    >
                        <Link to="/">Home</Link>
                        <ChevronRight size={14} />
                        <span aria-current="page">
                            {content.title}
                        </span>
                    </nav>

                    <div className="legal-header__content">
                        <FileText
                            size={38}
                            strokeWidth={1.3}
                        />

                        <span className="eyebrow">
                            Website information
                        </span>

                        <h1>{content.title}</h1>
                        <p>{content.introduction}</p>
                    </div>
                </div>
            </header>

            <section className="info-section info-section--cream">
                <div className="container legal-layout">
                    <aside className="legal-sidebar">
                        <h3>Legal information</h3>

                        <nav aria-label="Legal documents">
                            {navigation.map(item => (
                                <Link
                                    key={item.key}
                                    to={item.path}
                                    aria-current={
                                        document === item.key
                                            ? 'page'
                                            : undefined
                                    }
                                >
                                    {item.title}
                                </Link>
                            ))}
                        </nav>

                        <h3>On this page</h3>

                        <nav aria-label="Document contents">
                            {content.sections.map((section, index) => (
                                <a
                                    key={section.title}
                                    href={`#legal-section-${index + 1}`}
                                >
                                    {index + 1}. {section.title}
                                </a>
                            ))}
                        </nav>
                    </aside>

                    <article className="legal-document">
                        <div className="legal-draft-notice">
                            <Info size={22} />

                            <div>
                                <strong>
                                    Draft — not approved for publication
                                </strong>

                                <p>
                                    This document requires company
                                    approval, operational verification
                                    and appropriate legal review.
                                    No effective date has been assigned.
                                </p>
                            </div>
                        </div>

                        {content.sections.map((section, index) => (
                            <section
                                key={section.title}
                                id={`legal-section-${index + 1}`}
                            >
                                <h2>
                                    {index + 1}. {section.title}
                                </h2>

                                {section.paragraphs.map(paragraph => (
                                    <p key={paragraph}>
                                        {paragraph}
                                    </p>
                                ))}
                            </section>
                        ))}

                        <div className="legal-document__footer">
                            <p>
                                For general website enquiries,
                                visit our contact page.
                            </p>

                            <Link
                                to="/contact"
                                className="info-action info-action--outline"
                            >
                                Contact us
                            </Link>
                        </div>
                    </article>
                </div>
            </section>
        </div>
    );
}
