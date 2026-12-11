import { ArrowUpRight } from 'lucide-react';

import Button from '../../components/common/Button.jsx';

import './ConsultationSection.css';

export default function ConsultationSection() {
    return (
        <section className="consultation-home">
            <div className="container consultation-home__content">
                <span className="eyebrow">Your next chapter starts here</span>

                <h2>
                    Your vision.
                    <em> Our expertise.</em>
                </h2>

                <p>
                    Whether you are looking for your next property
                    or planning a construction project, start the
                    conversation with ECCOMIIMOS.
                </p>

                <div className="consultation-home__actions">
                    <Button
                        to="/contact?subject=consultation"
                        variant="accent"
                        size="large"
                        icon={ArrowUpRight}
                    >
                        Request a Consultation
                    </Button>

                    <Button
                        to="/properties"
                        variant="light"
                        size="large"
                    >
                        Explore Properties
                    </Button>
                </div>
            </div>
        </section>
    );
}
