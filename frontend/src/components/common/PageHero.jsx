import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

import './PageHero.css';

export default function PageHero({
    eyebrow,
    title,
    description,
    image,
    breadcrumbs = [],
}) {
    return (
        <section className="interior-hero">
            {image && (
                <img
                    src={image}
                    alt=""
                    onError={event => {
                        event.currentTarget.hidden = true;
                    }}
                />
            )}

            <div className="container interior-hero__content">
                <nav aria-label="Breadcrumb" className="interior-breadcrumbs">
                    <Link to="/">Home</Link>

                    {breadcrumbs.map((item, index) => (
                        <span key={`${item.label}-${index}`}>
                            <ChevronRight size={14} />

                            {item.to ? (
                                <Link to={item.to}>{item.label}</Link>
                            ) : (
                                <span aria-current="page">
                                    {item.label}
                                </span>
                            )}
                        </span>
                    ))}
                </nav>

                {eyebrow && (
                    <span className="eyebrow">{eyebrow}</span>
                )}

                <h1>{title}</h1>

                {description && <p>{description}</p>}
            </div>
        </section>
    );
}
