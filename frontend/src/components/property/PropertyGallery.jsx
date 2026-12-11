import { useEffect, useRef, useState } from 'react';

import {
    ChevronLeft,
    ChevronRight,
    Expand,
    X,
    ImageOff,
} from 'lucide-react';

import './PropertyGallery.css';

function GalleryImage({ src, alt }) {
    const [failed, setFailed] = useState(false);

    return failed ? (
        <div className="property-gallery__fallback">
            <ImageOff size={36} strokeWidth={1.3} />
            <span>Image unavailable</span>
        </div>
    ) : (
        <img
            src={src}
            alt={alt}
            onError={() => setFailed(true)}
        />
    );
}

export default function PropertyGallery({ images, title }) {
    const [active, setActive] = useState(0);
    const dialog = useRef(null);

    const gallery = images.filter(Boolean);
    const count = gallery.length;

    function move(direction) {
        if (count > 0) {
            setActive(value =>
                (value + direction + count) % count,
            );
        }
    }

    useEffect(() => {
        const element = dialog.current;

        function handleKey(event) {
            if (!element?.open || count <= 1) return;

            if (event.key === 'ArrowLeft') {
                setActive(value => (value - 1 + count) % count);
            }

            if (event.key === 'ArrowRight') {
                setActive(value => (value + 1) % count);
            }
        }

        window.addEventListener('keydown', handleKey);

        return () => window.removeEventListener(
            'keydown',
            handleKey,
        );
    }, [count]);

    if (!count) {
        return (
            <div className="property-gallery__fallback">
                <ImageOff size={36} />
                No property photographs available.
            </div>
        );
    }

    return (
        <div className="property-gallery">
            <div className="property-gallery__main">
                <GalleryImage
                    key={gallery[active]}
                    src={gallery[active]}
                    alt={`${title}, image ${active + 1}`}
                />

                <button
                    type="button"
                    className="property-gallery__expand"
                    onClick={() => dialog.current?.showModal()}
                >
                    <Expand size={17} />
                    View gallery
                </button>

                {count > 1 && (
                    <>
                        <button
                            type="button"
                            className="property-gallery__previous"
                            onClick={() => move(-1)}
                            aria-label="Previous image"
                        >
                            <ChevronLeft />
                        </button>

                        <button
                            type="button"
                            className="property-gallery__next"
                            onClick={() => move(1)}
                            aria-label="Next image"
                        >
                            <ChevronRight />
                        </button>
                    </>
                )}

                <span className="property-gallery__counter">
                    {active + 1} / {count}
                </span>
            </div>

            {count > 1 && (
                <div className="property-gallery__thumbnails">
                    {gallery.map((src, index) => (
                        <button
                            type="button"
                            key={`${src}-${index}`}
                            aria-label={`View image ${index + 1}`}
                            aria-pressed={index === active}
                            onClick={() => setActive(index)}
                        >
                            <GalleryImage src={src} alt="" />
                        </button>
                    ))}
                </div>
            )}

            <dialog
                ref={dialog}
                className="property-gallery__dialog"
                aria-label={`${title} image gallery`}
            >
                <div className="property-gallery__dialog-content">
                    <button
                        type="button"
                        className="property-gallery__close"
                        onClick={() => dialog.current?.close()}
                        aria-label="Close gallery"
                        autoFocus
                    >
                        <X />
                    </button>

                    <GalleryImage
                        key={gallery[active]}
                        src={gallery[active]}
                        alt={`${title}, image ${active + 1}`}
                    />

                    {count > 1 && (
                        <>
                            <button
                                type="button"
                                className="property-gallery__previous"
                                onClick={() => move(-1)}
                                aria-label="Previous image"
                            >
                                <ChevronLeft />
                            </button>

                            <button
                                type="button"
                                className="property-gallery__next"
                                onClick={() => move(1)}
                                aria-label="Next image"
                            >
                                <ChevronRight />
                            </button>
                        </>
                    )}
                </div>
            </dialog>
        </div>
    );
}
