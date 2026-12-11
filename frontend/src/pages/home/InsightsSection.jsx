import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

import SectionHeading from '../../components/common/SectionHeading.jsx';
import Button from '../../components/common/Button.jsx';
import { insightPreviews } from '../../data/home.data.js';

import './InsightsSection.css';

export default function InsightsSection() {
    return (
        <section className="section insights-home">
            <div className="container">
                <div className="home-section-top">
                    <SectionHeading
                        eyebrow="Ideas and perspectives"
                        title="Insights for your next move."
                        description="Explore property, architecture and construction topics."
                    />

                    <Button
                        to="/blog"
                        variant="outline"
                        icon={ArrowUpRight}
                    >
                        All Insights
                    </Button>
                </div>

                {insightPreviews.length ? (
                    <>
                        <p className="preview-notice">
                            Sample editorial topics for development.
                        </p>

                        <div className="grid-3">
                            {insightPreviews.map(article => (
                                <article className="insight-home-card" key={article.slug}>
                                    <Link
                                        to={`/blog/${article.slug}`}
                                        className="insight-home-card__image"
                                    >
                                        <img
                                            src={article.image}
                                            alt=""
                                            loading="lazy"
                                            onError={event => {
                                                event.currentTarget.hidden = true;
                                            }}
                                        />
                                    </Link>

                                    <div className="insight-home-card__content">
                                        <span>{article.category}</span>

                                        <h3>
                                            <Link to={`/blog/${article.slug}`}>
                                                {article.title}
                                            </Link>
                                        </h3>

                                        <p>{article.description}</p>

                                        <Link
                                            className="insight-home-card__link"
                                            to={`/blog/${article.slug}`}
                                        >
                                            Explore topic
                                            <ArrowUpRight size={17} />
                                        </Link>
                                    </div>
                                </article>
                            ))}
                        </div>
                    </>
                ) : (
                    <div className="home-empty-state">
                        <p>Published articles will appear here.</p>
                    </div>
                )}
            </div>
        </section>
    );
}
