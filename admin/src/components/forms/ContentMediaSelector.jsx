import { Image, Check, X } from 'lucide-react';

import { usePropertyPreview } from '../../hooks/usePropertyPreview.js';

import './ContentMediaSelector.css';

export function contentMediaSource(item) {
    const source = item?.url || item?.previewUrl || item?.src || '';

    if (typeof source !== 'string') return '';

    if (
        source.startsWith('blob:') ||
        source.startsWith('https://') ||
        (source.startsWith('/') && !source.startsWith('//'))
    ) {
        return source;
    }

    return '';
}

export default function ContentMediaSelector({
    value,
    onChange,
}) {
    const { media } = usePropertyPreview();

    const images = media.filter(item => {
        const mime = item.mimeType || item.type || '';

        return (
            String(mime).startsWith('image/') ||
            mime === 'image' ||
            Boolean(contentMediaSource(item))
        );
    });

    return (
        <section className="content-media-selector">
            <header>
                <div>
                    <h3>Featured media</h3>
                    <p>Select an existing media library item.</p>
                </div>

                {value && (
                    <button
                        type="button"
                        className="content-secondary"
                        onClick={() => onChange('')}
                    >
                        <X size={15} /> Clear
                    </button>
                )}
            </header>

            {!images.length ? (
                <div className="content-media-empty">
                    <Image size={28} />
                    <p>No compatible media items are available.</p>
                </div>
            ) : (
                <div className="content-media-grid">
                    {images.map(item => {
                        const source = contentMediaSource(item);

                        return (
                            <button
                                key={item.id}
                                type="button"
                                className={
                                    'content-media-option' +
                                    (value === item.id ? ' selected' : '')
                                }
                                aria-pressed={value === item.id}
                                onClick={() => onChange(item.id)}
                            >
                                <div className="content-media-image">
                                    {source ? (
                                        <img
                                            src={source}
                                            alt=""
                                            loading="lazy"
                                        />
                                    ) : (
                                        <Image size={26} />
                                    )}

                                    {value === item.id && (
                                        <span className="content-media-check">
                                            <Check size={15} />
                                        </span>
                                    )}
                                </div>

                                <span>
                                    {item.title || item.name || item.filename || item.id}
                                </span>
                            </button>
                        );
                    })}
                </div>
            )}
        </section>
    );
}