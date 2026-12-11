import { Search } from 'lucide-react';

import './ContentSeoPreview.css';

export default function ContentSeoPreview({
    values,
    type,
}) {
    const title = values.metaTitle || values.title || 'Page title';
    const description =
        values.metaDescription ||
        values.excerpt ||
        'Provide a useful description of this page.';

    const path = type === 'articles'
        ? `/blog/${values.slug || 'article-slug'}`
        : `/${values.slug || 'page-slug'}`;

    return (
        <section className="content-seo-preview">
            <header>
                <Search size={19} />

                <div>
                    <h3>Search appearance</h3>
                    <p>Illustrative search result preview</p>
                </div>
            </header>

            <div className="content-seo-result">
                <small>ECCOMIIMOS / {path}</small>
                <h4>{title}</h4>
                <p>{description}</p>
            </div>

            <div className="content-seo-counts">
                <span>
                    Meta title: {String(values.metaTitle || '').length}/70
                </span>

                <span>
                    Description: {String(values.metaDescription || '').length}/170
                </span>
            </div>
        </section>
    );
}