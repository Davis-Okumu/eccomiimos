import { X, Pencil, Star } from 'lucide-react';

import { useContentPreview } from '../../hooks/useContentPreview.js';
import { usePropertyPreview } from '../../hooks/usePropertyPreview.js';

import { contentModules } from
    '../../features/content/content.constants.js';

import { contentDate } from
    '../../features/content/content.utils.js';

import { contentMediaSource } from
    '../forms/ContentMediaSelector.jsx';

import ContentSeoPreview from './ContentSeoPreview.jsx';

import './ContentRecordDetails.css';

export default function ContentRecordDetails({
    type,
    record,
    onClose,
    onEdit,
}) {
    const content = useContentPreview();
    const { media } = usePropertyPreview();

    const config = contentModules[type];

    const selectedMedia = media.find(
        item => item.id === record.mediaId,
    );

    const source = contentMediaSource(selectedMedia);

    const category = content.records.categories.find(
        item => item.id === record.categoryId,
    );

    return (
        <article className="content-details">
            <header className="content-details-header">
                <div>
                    <span className="content-eyebrow">
                        {config.singular} preview
                    </span>

                    <h2>{record.title}</h2>

                    <span className={`content-status status-${record.status}`}>
                        {record.status}
                    </span>
                </div>

                <button
                    className="content-icon-button"
                    aria-label="Close details"
                    onClick={onClose}
                >
                    <X size={21} />
                </button>
            </header>

            {source && (
                <img
                    className="content-details-image"
                    src={source}
                    alt=""
                />
            )}

            {type === 'testimonials' && (
                <div
                    className="content-rating"
                    aria-label={`${record.rating} out of 5 stars`}
                >
                    {Array.from({ length: 5 }, (_, index) => (
                        <Star
                            key={index}
                            size={19}
                            fill={index < record.rating
                                ? 'currentColor'
                                : 'none'}
                        />
                    ))}
                </div>
            )}

            <dl className="content-details-meta">
                {record.slug && (
                    <div>
                        <dt>URL slug</dt>
                        <dd>{record.slug}</dd>
                    </div>
                )}

                {record.author && (
                    <div>
                        <dt>Author</dt>
                        <dd>{record.author}</dd>
                    </div>
                )}

                {(category || record.category) && (
                    <div>
                        <dt>Category</dt>
                        <dd>{category?.title || record.category}</dd>
                    </div>
                )}

                {record.sectionType && (
                    <div>
                        <dt>Section type</dt>
                        <dd>{record.sectionType}</dd>
                    </div>
                )}

                {record.sortOrder !== undefined && (
                    <div>
                        <dt>Display order</dt>
                        <dd>{record.sortOrder}</dd>
                    </div>
                )}

                <div>
                    <dt>Last publication</dt>
                    <dd>{contentDate(record.publishedAt)}</dd>
                </div>

                {type === 'testimonials' && (
                    <div>
                        <dt>Publication consent</dt>
                        <dd>{record.consent ? 'Recorded' : 'Not recorded'}</dd>
                    </div>
                )}
            </dl>

            {record.excerpt && (
                <p className="content-details-excerpt">
                    {record.excerpt}
                </p>
            )}

            <div className="content-details-body">
                {record.body || record.description || 'No additional content.'}
            </div>

            {record.buttonLabel && (
                <div className="content-details-cta">
                    <strong>{record.buttonLabel}</strong>
                    <small>{record.buttonUrl}</small>
                </div>
            )}

            {['articles', 'pages'].includes(type) && (
                <ContentSeoPreview values={record} type={type} />
            )}

            <div className="content-notice">
                Development preview only. This content is not live.
            </div>

            <button className="content-primary" onClick={onEdit}>
                <Pencil size={16} /> Edit content
            </button>
        </article>
    );
}