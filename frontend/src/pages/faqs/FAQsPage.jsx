import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import {
    Search,
    SearchX,
    Plus,
    ArrowUpRight,
    MessageCircle,
} from 'lucide-react';

import PageHero from '../../components/common/PageHero.jsx';

import {
    faqs,
    faqCategories,
} from '../../data/faqs.data.js';

import { companyImages } from '../../data/company.data.js';
import { usePageTitle } from '../../hooks/usePageTitle.js';

import '../../styles/information.css';
import './FAQsPage.css';

export default function FAQsPage() {
    usePageTitle('Frequently Asked Questions');

    const [query, setQuery] = useState('');
    const [category, setCategory] = useState('');

    const results = useMemo(() => {
        const term = query.trim().toLowerCase();

        return faqs.filter(item =>
            (!category || item.category === category) &&
            [
                item.question,
                item.answer,
                item.category,
            ].join(' ').toLowerCase().includes(term),
        );
    }, [query, category]);

    function reset() {
        setQuery('');
        setCategory('');
    }

    return (
        <div className="faq-page">
            <PageHero
                eyebrow="Information and guidance"
                title="Answers to your questions."
                description="Find helpful information about property enquiries, construction services and the ECCOMIIMOS website."
                image={companyImages.interior}
                breadcrumbs={[{ label: 'FAQs' }]}
            />

            <section className="info-section info-section--cream">
                <div className="container faq-layout">
                    <aside className="faq-sidebar">
                        <h3>Browse by topic</h3>

                        <div className="faq-categories">
                            {['', ...faqCategories].map(item => (
                                <button
                                    key={item}
                                    type="button"
                                    aria-pressed={category === item}
                                    onClick={() => setCategory(item)}
                                >
                                    {item || 'All questions'}

                                    <span>
                                        {item
                                            ? faqs.filter(
                                                faq => faq.category === item,
                                            ).length
                                            : faqs.length}
                                    </span>
                                </button>
                            ))}
                        </div>

                        <div className="faq-help">
                            <MessageCircle
                                size={30}
                                strokeWidth={1.4}
                            />

                            <h3>Need more information?</h3>

                            <p>
                                Explore the contact page
                                for further assistance.
                            </p>

                            <Link to="/contact">
                                Contact us
                                <ArrowUpRight size={18} />
                            </Link>
                        </div>
                    </aside>

                    <div className="faq-main">
                        <div className="info-heading">
                            <span className="eyebrow">
                                Frequently asked questions
                            </span>

                            <h2>
                                {category || 'How can we help?'}
                            </h2>
                        </div>

                        <label className="info-search">
                            <Search size={19} />

                            <input
                                aria-label="Search frequently asked questions"
                                placeholder="Search for an answer..."
                                value={query}
                                maxLength={150}
                                onChange={e => setQuery(
                                    e.target.value,
                                )}
                            />
                        </label>

                        <div className="faq-result-count">
                            <span role="status">
                                {results.length} questions
                            </span>

                            {(query || category) && (
                                <button
                                    type="button"
                                    onClick={reset}
                                >
                                    Clear filters
                                </button>
                            )}
                        </div>

                        {results.length > 0 ? (
                            <div className="faq-accordion">
                                {results.map(item => (
                                    <details key={item.id}>
                                        <summary>
                                            <span>{item.question}</span>
                                            <Plus size={21} />
                                        </summary>

                                        <div className="faq-answer">
                                            <span>
                                                {item.category}
                                            </span>

                                            <p>{item.answer}</p>
                                        </div>
                                    </details>
                                ))}
                            </div>
                        ) : (
                            <div className="info-empty">
                                <SearchX size={40} />

                                <h3>No matching questions</h3>

                                <p>
                                    Try another search term
                                    or choose a different topic.
                                </p>

                                <button
                                    type="button"
                                    className="info-action"
                                    onClick={reset}
                                >
                                    View all questions
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </section>
        </div>
    );
}
