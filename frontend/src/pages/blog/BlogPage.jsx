import { useMemo } from 'react';

import {
    Link,
    useLocation,
    useSearchParams,
} from 'react-router-dom';

import {
    ArrowUpRight,
    Search,
    SearchX,
} from 'lucide-react';

import PageHero from '../../components/common/PageHero.jsx';
import ArticleCard from '../../components/common/ArticleCard.jsx';
import ConstructionCTA from '../../components/service/ConstructionCTA.jsx';

import { articles } from '../../data/insights.data.js';
import { companyImages } from '../../data/company.data.js';
import { usePageTitle } from '../../hooks/usePageTitle.js';

import '../../styles/information.css';
import './BlogPage.css';

export default function BlogPage() {
    usePageTitle('Insights');

    const location = useLocation();
    const [params, setParams] = useSearchParams();

    const basePath = location.pathname.startsWith('/insights')
        ? '/insights'
        : '/blog';

    const query = params.get('q') || '';
    const category = params.get('category') || '';

    const categories = [
        ...new Set(articles.map(article => article.category)),
    ];

    const results = useMemo(() => {
        const term = query.trim().toLowerCase();

        return articles.filter(article =>
            (!category || article.category === category) &&
            [
                article.title,
                article.category,
                article.excerpt,
            ].join(' ').toLowerCase().includes(term),
        );
    }, [query, category]);

    const featured = !query && !category
        ? articles[0]
        : null;

    const collection = featured
        ? results.filter(item => item.id !== featured.id)
        : results;

    function update(key, value) {
        setParams(previous => {
            const next = new URLSearchParams(previous);

            if (value) next.set(key, value);
            else next.delete(key);

            return next;
        }, { replace: key === 'q' });
    }

    return (
        <div className="insights-page">
            <PageHero
                eyebrow="The ECCOMIIMOS journal"
                title="Ideas. Perspectives. Possibilities."
                description="Explore perspectives on property, construction and the spaces we inhabit."
                image={companyImages.interior}
                breadcrumbs={[{ label: 'Insights' }]}
            />

            <section className="info-section info-section--cream">
                <div className="container">
                    <div className="info-heading">
                        <span className="eyebrow">
                            Editorial collection
                        </span>

                        <h2>Thoughts beyond the blueprint.</h2>

                        <p>
                            Discover useful perspectives on
                            real estate, architecture and
                            construction planning.
                        </p>
                    </div>

                    {articles.length > 0 && (
                        <p className="info-notice">
                            Development editorial previews.
                            Articles require company review
                            before publication.
                        </p>
                    )}

                    {featured && (
                        <article className="insights-featured">
                            <Link
                                to={`${basePath}/${featured.slug}`}
                                className="info-image"
                            >
                                <img
                                    src={featured.image}
                                    alt={featured.title}
                                    loading="lazy"
                                    onError={e => {
                                        e.currentTarget.hidden = true;
                                    }}
                                />
                            </Link>

                            <div className="insights-featured__content">
                                <span className="eyebrow">
                                    Featured insight
                                </span>

                                <span className="insights-featured__category">
                                    {featured.category}
                                </span>

                                <h2>{featured.title}</h2>
                                <p>{featured.excerpt}</p>

                                <Link
                                    to={`${basePath}/${featured.slug}`}
                                    className="info-action"
                                >
                                    Read featured article
                                    <ArrowUpRight size={18} />
                                </Link>
                            </div>
                        </article>
                    )}

                    <div className="insights-filters">
                        <div className="info-tabs">
                            {['', ...categories].map(item => (
                                <button
                                    key={item}
                                    type="button"
                                    aria-pressed={category === item}
                                    onClick={() => update(
                                        'category',
                                        item,
                                    )}
                                >
                                    {item || 'All insights'}
                                </button>
                            ))}
                        </div>

                        <label className="info-search">
                            <Search size={18} />

                            <input
                                aria-label="Search insights"
                                placeholder="Search articles..."
                                value={query}
                                maxLength={150}
                                onChange={e => update(
                                    'q',
                                    e.target.value,
                                )}
                            />
                        </label>
                    </div>

                    <div className="insights-results">
                        <span role="status">
                            {results.length} articles
                        </span>

                        {(query || category) && (
                            <button
                                type="button"
                                onClick={() => setParams({})}
                            >
                                Clear filters
                            </button>
                        )}
                    </div>

                    {collection.length > 0 ? (
                        <div className="insights-grid">
                            {collection.map(article => (
                                <ArticleCard
                                    key={article.id}
                                    article={article}
                                    basePath={basePath}
                                />
                            ))}
                        </div>
                    ) : !featured && (
                        <div className="info-empty">
                            <SearchX size={40} strokeWidth={1.4} />

                            <h3>
                                {articles.length
                                    ? 'No matching articles'
                                    : 'New insights coming soon'}
                            </h3>

                            <p>
                                {articles.length
                                    ? 'Try another search or category.'
                                    : 'Published articles will appear here.'}
                            </p>

                            {(query || category) && (
                                <button
                                    type="button"
                                    className="info-action"
                                    onClick={() => setParams({})}
                                >
                                    View all articles
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </section>

            <ConstructionCTA />
        </div>
    );
}
