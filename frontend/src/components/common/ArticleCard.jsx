import { Link } from 'react-router-dom';
import { ArrowUpRight, Clock3 } from 'lucide-react';

import './ArticleCard.css';

export default function ArticleCard({
    article,
    basePath = '/blog',
}) {
    return (
        <article className="editorial-card">
            <Link
                to={`${basePath}/${article.slug}`}
                className="editorial-card__image"
                aria-label={`Read ${article.title}`}
            >
                <img
                    src={article.image}
                    alt=""
                    loading="lazy"
                    onError={e => {
                        e.currentTarget.hidden = true;
                    }}
                />

                <span>{article.category}</span>
            </Link>

            <div className="editorial-card__body">
                <div className="editorial-card__meta">
                    <Clock3 size={14} />
                    {article.readMinutes} min read

                    {article.isDemo && (
                        <span> / Editorial preview</span>
                    )}
                </div>

                <h3>
                    <Link to={`${basePath}/${article.slug}`}>
                        {article.title}
                    </Link>
                </h3>

                <p>{article.excerpt}</p>

                <Link
                    to={`${basePath}/${article.slug}`}
                    className="editorial-card__link"
                >
                    Read article
                    <ArrowUpRight size={18} />
                </Link>
            </div>
        </article>
    );
}
