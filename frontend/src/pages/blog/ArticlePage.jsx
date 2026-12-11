import { useState } from 'react';

import {
    Link,
    useLocation,
    useParams,
} from 'react-router-dom';

import {
    ArrowLeft,
    ArrowUpRight,
    ChevronRight,
    Clock3,
    Copy,
    Check,
} from 'lucide-react';

import ArticleCard from '../../components/common/ArticleCard.jsx';
import ConstructionCTA from '../../components/service/ConstructionCTA.jsx';

import {
    findArticle,
    relatedArticles,
} from '../../data/insights.data.js';

import { usePageTitle } from '../../hooks/usePageTitle.js';

import '../../styles/information.css';
import './ArticlePage.css';

export default function ArticlePage() {
    const { slug } = useParams();
    const location = useLocation();

    const basePath = location.pathname.startsWith('/insights')
        ? '/insights'
        : '/blog';

    const article = findArticle(slug);

    const [copyResult, setCopyResult] = useState({
        slug: null,
        message: '',
        copied: false,
    });

    usePageTitle(article?.title || 'Article unavailable');

    async function copyLink() {
        try {
            await navigator.clipboard.writeText(
                window.location.href,
            );

            setCopyResult({
                slug,
                message: 'Article link copied.',
                copied: true,
            });
        }
        catch {
            setCopyResult({
                slug,
                message: 'Copy the address from your browser.',
                copied: false,
            });
        }
    }

    if (!article) {
        return (
            <section className="info-section">
                <div className="container">
                    <div className="info-empty">
                        <h1>Article unavailable</h1>

                        <p>
                            This article could not be found
                            or has not been published.
                        </p>

                        <Link
                            to={basePath}
                            className="info-action"
                        >
                            <ArrowLeft size={18} />
                            Back to insights
                        </Link>
                    </div>
                </div>
            </section>
        );
    }

    const related = relatedArticles(article);
    const copied =
        copyResult.slug === slug && copyResult.copied;

    return (
        <div className="article-page">
            <header className="article-header">
                <div className="container">
                    <nav
                        className="info-breadcrumb"
                        aria-label="Breadcrumb"
                    >
                        <Link to="/">Home</Link>
                        <ChevronRight size={14} />
                        <Link to={basePath}>Insights</Link>
                        <ChevronRight size={14} />
                        <span aria-current="page">
                            {article.title}
                        </span>
                    </nav>

                    <div className="article-header__text">
                        <span className="eyebrow">
                            {article.category}
                        </span>

                        <h1>{article.title}</h1>
                        <p>{article.excerpt}</p>

                        <div className="article-meta">
                            <span>{article.author}</span>

                            <span>
                                <Clock3 size={16} />
                                {article.readMinutes} min read
                            </span>
                        </div>
                    </div>

                    <div className="info-image article-cover">
                        <img
                            src={article.image}
                            alt="Illustrative architectural photography"
                            onError={e => {
                                e.currentTarget.hidden = true;
                            }}
                        />
                    </div>
                </div>
            </header>

            <section className="info-section info-section--white">
                <div className="container article-layout">
                    <aside className="article-sidebar">
                        <h3>In this article</h3>

                        <nav aria-label="Article contents">
                            {article.sections.map((section, index) => (
                                <a
                                    key={section.title}
                                    href={`#article-section-${index + 1}`}
                                >
                                    {section.title}
                                </a>
                            ))}
                        </nav>

                        <button
                            type="button"
                            onClick={copyLink}
                        >
                            {copied
                                ? <Check size={18} />
                                : <Copy size={18} />}
                            Copy article link
                        </button>

                        <p role="status">
                            {copyResult.slug === slug
                                ? copyResult.message
                                : ''}
                        </p>
                    </aside>

                    <article className="article-body">
                        <p className="info-notice">
                            Editorial preview. This article is
                            general information and is not a
                            substitute for property-specific
                            professional advice.
                        </p>

                        {article.sections.map((section, index) => (
                            <section
                                key={section.title}
                                id={`article-section-${index + 1}`}
                            >
                                <h2>{section.title}</h2>

                                {section.paragraphs.map(paragraph => (
                                    <p key={paragraph}>
                                        {paragraph}
                                    </p>
                                ))}
                            </section>
                        ))}

                        <div className="article-end">
                            <Link to={basePath}>
                                <ArrowLeft size={18} />
                                All insights
                            </Link>

                            <Link to="/contact">
                                Get in touch
                                <ArrowUpRight size={18} />
                            </Link>
                        </div>
                    </article>
                </div>
            </section>

            {related.length > 0 && (
                <section className="info-section info-section--cream">
                    <div className="container">
                        <div className="info-heading">
                            <span className="eyebrow">
                                Continue reading
                            </span>
                            <h2>More perspectives.</h2>
                        </div>

                        <div className="article-related">
                            {related.map(item => (
                                <ArticleCard
                                    key={item.id}
                                    article={item}
                                    basePath={basePath}
                                />
                            ))}
                        </div>
                    </div>
                </section>
            )}

            <ConstructionCTA />
        </div>
    );
}
