import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

import './ConstructionCTA.css';

export default function ConstructionCTA({
    title = 'Every great project begins with a conversation.',
    description = 'Tell us about your vision and explore the possibilities.',
}) {
    return (
        <section className="construction-cta">
            <div className="container construction-cta__inner">
                <div>
                    <span className="eyebrow">Build with purpose</span>
                    <h2>{title}</h2>
                    <p>{description}</p>
                </div>

                <Link to="/contact">
                    Request a consultation
                    <ArrowUpRight size={20} />
                </Link>
            </div>
        </section>
    );
}
