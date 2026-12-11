import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

import {
    Search,
    SearchX,
    X,
} from 'lucide-react';

import PageHero from '../../components/common/PageHero.jsx';
import ProjectCard from '../../components/project/ProjectCard.jsx';
import ConstructionCTA from '../../components/service/ConstructionCTA.jsx';

import {
    projects,
    projectStatuses,
} from '../../data/projects.data.js';

import {
    constructionImages,
} from '../../data/construction.data.js';

import { usePageTitle } from '../../hooks/usePageTitle.js';

import './ProjectsPage.css';

const statuses = [
    { value: '', label: 'All projects' },
    ...Object.entries(projectStatuses).map(([value, label]) => ({
        value,
        label,
    })),
];

export default function ProjectsPage() {
    usePageTitle('Project Portfolio');

    const [params, setParams] = useSearchParams();

    const status = params.get('status') || '';
    const category = params.get('category') || '';
    const query = params.get('q') || '';

    const categories = [
        ...new Set(projects.map(project => project.category)),
    ];

    const results = useMemo(() => {
        const search = query.trim().toLowerCase();

        return projects.filter(project => {
            if (status && project.status !== status) return false;

            if (category && project.category !== category) {
                return false;
            }

            if (
                search &&
                ![
                    project.title,
                    project.category,
                    project.location,
                ].join(' ').toLowerCase().includes(search)
            ) {
                return false;
            }

            return true;
        });
    }, [status, category, query]);

    function update(key, value) {
        setParams(previous => {
            const next = new URLSearchParams(previous);

            if (value) next.set(key, value);
            else next.delete(key);

            return next;
        }, { replace: key === 'q' });
    }

    return (
        <div className="projects-page">
            <PageHero
                eyebrow="Architecture in practice"
                title="Spaces that tell a story."
                description="Explore our project portfolio, from initial development concepts to completed spaces."
                image={constructionImages.architecture}
                breadcrumbs={[{ label: 'Projects' }]}
            />

            <section className="section portfolio-section">
                <div className="container">
                    <div className="portfolio-heading">
                        <div>
                            <span className="eyebrow">
                                Selected portfolio
                            </span>
                            <h2>Explore our projects.</h2>
                        </div>

                        <p>
                            Residential, commercial and
                            development project categories,
                            presented through architectural
                            imagery and project information.
                        </p>
                    </div>

                    {projects.length > 0 && (
                        <p className="construction-demo-note">
                            All portfolio entries, locations,
                            progress figures and photographs are
                            illustrative. They are not claims of
                            actual completed company projects.
                        </p>
                    )}

                    <div className="portfolio-filters">
                        <div
                            className="portfolio-status-tabs"
                            aria-label="Filter projects by status"
                        >
                            {statuses.map(item => (
                                <button
                                    type="button"
                                    key={item.value}
                                    aria-pressed={status === item.value}
                                    onClick={() => update(
                                        'status',
                                        item.value,
                                    )}
                                >
                                    {item.label}
                                </button>
                            ))}
                        </div>

                        <div className="portfolio-filter-controls">
                            <label className="portfolio-search">
                                <Search size={18} />

                                <input
                                    aria-label="Search projects"
                                    placeholder="Search projects..."
                                    value={query}
                                    maxLength={150}
                                    onChange={event => update(
                                        'q',
                                        event.target.value,
                                    )}
                                />
                            </label>

                            <select
                                aria-label="Project category"
                                value={category}
                                onChange={event => update(
                                    'category',
                                    event.target.value,
                                )}
                            >
                                <option value="">
                                    All categories
                                </option>

                                {categories.map(item => (
                                    <option key={item}>
                                        {item}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div className="portfolio-result-count">
                        <span role="status">
                            {results.length} projects
                        </span>

                        {(query || category || status) && (
                            <button
                                type="button"
                                onClick={() => setParams({})}
                            >
                                <X size={16} />
                                Clear filters
                            </button>
                        )}
                    </div>

                    {results.length > 0 ? (
                        <div className="portfolio-grid">
                            {results.map(project => (
                                <ProjectCard
                                    key={project.id}
                                    project={project}
                                />
                            ))}
                        </div>
                    ) : (
                        <div className="portfolio-empty">
                            <SearchX size={42} strokeWidth={1.3} />

                            <h3>
                                {projects.length
                                    ? 'No matching projects'
                                    : 'Our portfolio is coming together'}
                            </h3>

                            <p>
                                {projects.length
                                    ? 'Try adjusting your filters.'
                                    : 'Published projects will appear here.'}
                            </p>

                            {(query || category || status) && (
                                <button
                                    type="button"
                                    onClick={() => setParams({})}
                                >
                                    View all projects
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </section>

            <ConstructionCTA
                title="Your project could be the next chapter."
            />
        </div>
    );
}
