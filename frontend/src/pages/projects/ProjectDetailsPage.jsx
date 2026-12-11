import { Link, useParams } from 'react-router-dom';

import {
    ArrowLeft,
    ArrowUpRight,
    MapPin,
    Building2,
    ClipboardList,
    Check,
    ChevronRight,
} from 'lucide-react';

import PropertyGallery from '../../components/property/PropertyGallery.jsx';
import ProjectCard from '../../components/project/ProjectCard.jsx';
import ConstructionCTA from '../../components/service/ConstructionCTA.jsx';

import {
    findProject,
    findRelatedProjects,
    projectStatuses,
} from '../../data/projects.data.js';

import { usePageTitle } from '../../hooks/usePageTitle.js';

import './ProjectDetailsPage.css';

export default function ProjectDetailsPage() {
    const { slug } = useParams();
    const project = findProject(slug);

    usePageTitle(project?.title || 'Project unavailable');

    if (!project) {
        return (
            <section className="section project-unavailable">
                <div className="container">
                    <span className="eyebrow">
                        Project unavailable
                    </span>

                    <h1>This project could not be found.</h1>

                    <p>
                        The requested project may not have
                        been published.
                    </p>

                    <Link to="/projects">
                        <ArrowLeft size={18} />
                        Explore projects
                    </Link>
                </div>
            </section>
        );
    }

    const related = findRelatedProjects(project);

    return (
        <div className="project-details-page">
            <section className="project-detail-intro">
                <div className="container">
                    <nav
                        className="project-detail-breadcrumb"
                        aria-label="Breadcrumb"
                    >
                        <Link to="/">Home</Link>
                        <ChevronRight size={14} />
                        <Link to="/projects">Projects</Link>
                        <ChevronRight size={14} />
                        <span aria-current="page">
                            {project.title}
                        </span>
                    </nav>

                    <div className="project-detail-heading">
                        <div>
                            <span className="eyebrow">
                                {project.category} / Demo project
                            </span>

                            <h1>{project.title}</h1>

                            <p>
                                <MapPin size={18} />
                                {project.location}
                            </p>
                        </div>

                        <span className="project-detail-status">
                            {projectStatuses[project.status]}
                        </span>
                    </div>

                    <PropertyGallery
                        key={project.id}
                        images={project.gallery}
                        title={project.title}
                    />

                    <p className="project-detail-photo-note">
                        Illustrative photography, not verified
                        company project photographs.
                    </p>
                </div>
            </section>

            <section className="section project-detail-content">
                <div className="container project-detail-layout">
                    <div className="project-detail-main">
                        <article className="project-detail-panel">
                            <span className="eyebrow">
                                Project overview
                            </span>

                            <h2>The story behind the space.</h2>
                            <p>{project.description}</p>
                        </article>

                        <article className="project-detail-panel">
                            <h2>Project scope</h2>

                            <div className="project-detail-scope">
                                {project.scope.map(item => (
                                    <div key={item}>
                                        <Check size={20} />
                                        {item}
                                    </div>
                                ))}
                            </div>
                        </article>

                        <article className="project-detail-panel">
                            <h2>Project progress</h2>

                            <div className="project-detail-progress">
                                <div>
                                    <span>
                                        Illustrative completion
                                    </span>

                                    <strong>
                                        {project.progress}%
                                    </strong>
                                </div>

                                <progress
                                    max="100"
                                    value={project.progress}
                                    aria-label="Illustrative project completion"
                                />

                                <p>
                                    Demonstration progress data.
                                    Actual project updates will
                                    be managed through the
                                    administration dashboard.
                                </p>
                            </div>
                        </article>
                    </div>

                    <aside className="project-detail-facts">
                        <span className="eyebrow">
                            Project information
                        </span>

                        <h2>At a glance.</h2>

                        <dl>
                            <div>
                                <dt>
                                    <Building2 size={18} />
                                    Category
                                </dt>
                                <dd>{project.category}</dd>
                            </div>

                            <div>
                                <dt>
                                    <MapPin size={18} />
                                    Location
                                </dt>
                                <dd>{project.location}</dd>
                            </div>

                            <div>
                                <dt>
                                    <ClipboardList size={18} />
                                    Status
                                </dt>
                                <dd>
                                    {projectStatuses[project.status]}
                                </dd>
                            </div>

                            <div>
                                <dt>Reference</dt>
                                <dd>{project.reference}</dd>
                            </div>
                        </dl>

                        <Link to="/contact">
                            Discuss a similar project
                            <ArrowUpRight size={18} />
                        </Link>

                        <p>
                            All information on this project
                            is demonstration content.
                        </p>
                    </aside>
                </div>
            </section>

            {related.length > 0 && (
                <section className="section project-related">
                    <div className="container">
                        <div className="project-related__heading">
                            <div>
                                <span className="eyebrow">
                                    Discover more
                                </span>
                                <h2>Explore related projects.</h2>
                            </div>

                            <Link to="/projects">
                                All projects
                                <ArrowUpRight size={18} />
                            </Link>
                        </div>

                        <div className="project-related__grid">
                            {related.map(item => (
                                <ProjectCard
                                    key={item.id}
                                    project={item}
                                />
                            ))}
                        </div>
                    </div>
                </section>
            )}

            <ConstructionCTA />
        </div>
    );
}
