import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

import SectionHeading from '../../components/common/SectionHeading.jsx';
import Button from '../../components/common/Button.jsx';
import { projectPreviews } from '../../data/home.data.js';

import './FeaturedProjects.css';

export default function FeaturedProjects() {
    return (
        <section className="section projects-home">
            <div className="container">
                <div className="home-section-top">
                    <SectionHeading
                        eyebrow="Project portfolio"
                        title="Architecture in action."
                        description="Explore the possibilities of thoughtful design and construction."
                    />

                    <Button
                        to="/projects"
                        variant="outline"
                        icon={ArrowUpRight}
                    >
                        Explore Projects
                    </Button>
                </div>

                {projectPreviews.length ? (
                    <>
                        <p className="preview-notice">
                            Illustrative concepts, not completed
                            ECCOMIIMOS projects.
                        </p>

                        <div className="projects-home__grid">
                            {projectPreviews.map(project => (
                                <Link
                                    to={`/projects/${project.slug}`}
                                    className="project-home-card"
                                    key={project.slug}
                                >
                                    <img
                                        src={project.image}
                                        alt=""
                                        loading="lazy"
                                        onError={event => {
                                            event.currentTarget.hidden = true;
                                        }}
                                    />

                                    <div className="project-home-card__content">
                                        <span>{project.category} / Concept</span>
                                        <h3>{project.title}</h3>
                                        <ArrowUpRight size={25} />
                                    </div>
                                </Link>
                            ))}
                        </div>
                    </>
                ) : (
                    <div className="home-empty-state">
                        <h3>Project portfolio</h3>
                        <p>Published projects will appear here.</p>
                    </div>
                )}
            </div>
        </section>
    );
}
