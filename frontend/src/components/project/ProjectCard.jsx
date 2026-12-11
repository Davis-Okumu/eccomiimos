import { Link } from 'react-router-dom';
import { ArrowUpRight, MapPin } from 'lucide-react';

import {
    projectStatuses,
} from '../../data/projects.data.js';

import './ProjectCard.css';

export default function ProjectCard({ project }) {
    return (
        <article className="portfolio-project-card">
            <Link
                to={`/projects/${project.slug}`}
                className="portfolio-project-card__image"
                aria-label={`View ${project.title}`}
            >
                <img
                    src={project.image}
                    alt=""
                    loading="lazy"
                    onError={event => {
                        event.currentTarget.hidden = true;
                    }}
                />

                <span className="portfolio-project-card__status">
                    {projectStatuses[project.status]}
                </span>

                <span className="portfolio-project-card__arrow">
                    <ArrowUpRight size={23} />
                </span>
            </Link>

            <div className="portfolio-project-card__body">
                <span className="eyebrow">
                    {project.category}
                    {project.isDemo ? ' / Demo project' : ''}
                </span>

                <h3>
                    <Link to={`/projects/${project.slug}`}>
                        {project.title}
                    </Link>
                </h3>

                <div className="portfolio-project-card__location">
                    <MapPin size={16} />
                    {project.location}
                </div>

                {project.status === 'ongoing' && (
                    <div className="portfolio-project-card__progress">
                        <div>
                            <span>Illustrative progress</span>
                            <strong>{project.progress}%</strong>
                        </div>

                        <progress
                            max="100"
                            value={project.progress}
                            aria-label="Illustrative project progress"
                        />
                    </div>
                )}
            </div>
        </article>
    );
}
