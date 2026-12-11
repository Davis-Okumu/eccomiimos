import {
    constructionProcess,
} from '../../data/construction.data.js';

import './ConstructionProcess.css';

export default function ConstructionProcess() {
    return (
        <section className="section construction-process">
            <div className="container">
                <div className="construction-process__heading">
                    <span className="eyebrow">Our approach</span>
                    <h2>From vision to reality.</h2>
                    <p>
                        A clear and considered approach to
                        planning and delivering your project.
                    </p>
                </div>

                <div className="construction-process__grid">
                    {constructionProcess.map(step => (
                        <article key={step.number}>
                            <span>{step.number}</span>
                            <h3>{step.title}</h3>
                            <p>{step.description}</p>
                        </article>
                    ))}
                </div>
            </div>
        </section>
    );
}
