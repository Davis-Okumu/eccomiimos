import { Quote, Star } from 'lucide-react';

import SectionHeading from '../../components/common/SectionHeading.jsx';

import './TestimonialsSection.css';

export default function TestimonialsSection({ testimonials = [] }) {
    if (!testimonials.length) return null;

    return (
        <section className="section testimonials-home">
            <div className="container">
                <SectionHeading
                    centered
                    eyebrow="Client experiences"
                    title="Words from our clients."
                />

                <div className="grid-3">
                    {testimonials.map(item => (
                        <article
                            key={item.publicId}
                            className="testimonial-home-card"
                        >
                            <Quote size={34} strokeWidth={1} />

                            {item.rating > 0 && (
                                <div
                                    className="testimonial-home-card__rating"
                                    aria-label={`${item.rating} out of 5 stars`}
                                >
                                    {Array.from({
                                        length: Math.min(5, item.rating),
                                    }, (_, index) => (
                                        <Star
                                            key={index}
                                            size={15}
                                            fill="currentColor"
                                        />
                                    ))}
                                </div>
                            )}

                            <blockquote>{item.body}</blockquote>
                            <strong>{item.displayName}</strong>

                            {item.displayTitle && (
                                <small>{item.displayTitle}</small>
                            )}
                        </article>
                    ))}
                </div>
            </div>
        </section>
    );
}
