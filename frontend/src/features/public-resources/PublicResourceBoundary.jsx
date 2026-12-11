import {
    useEffect,
    useState,
} from 'react';

import {
    Link,
    useParams,
} from 'react-router-dom';

import {
    getPublicDescriptor,
    publicReadPath,
} from './public-resource.contract.mjs';

import {
    publicReadsEnabled,
    readPublicResource,
} from './public-resource.transport.js';

import './PublicResourcePage.css';

function RecordContent({ record, detail }) {
    const description =
        record.description ||
        record.summary ||
        record.excerpt ||
        record.answer ||
        record.body;

    return (
        <>
            <h2>
                {record.title ||
                 record.name ||
                 record.question ||
                 'Information'}
            </h2>

            {record.status && (
                <span className="epr__status">
                    {String(record.status).replace(/_/g, ' ')}
                </span>
            )}

            {record.currency && record.askingPrice && (
                <strong>
                    {record.currency} {record.askingPrice}
                </strong>
            )}

            {description && (
                <p className={
                    detail
                        ? 'epr__description'
                        : 'epr__description epr__description--excerpt'
                }>
                    {description}
                </p>
            )}
        </>
    );
}

function PublicResourcePage({ resource, slug }) {
    const descriptor = getPublicDescriptor(resource);

    const [page, setPage] = useState(1);
    const [revision, setRevision] = useState(0);

    const [state, setState] = useState({
        key: null,
        status: 'loading',
        data: null,
    });

    const requestKey = JSON.stringify([
        resource, slug, page, revision,
    ]);

    useEffect(() => {
        const controller = new AbortController();
        let active = true;

        setState({
            key: requestKey,
            status: 'loading',
            data: null,
        });

        readPublicResource({
            key: resource,
            slug,
            page,
            signal: controller.signal,
        })
            .then(data => {
                if (active && !controller.signal.aborted) {
                    setState({
                        key: requestKey,
                        status: 'ready',
                        data,
                    });
                }
            })
            .catch(() => {
                if (active && !controller.signal.aborted) {
                    setState({
                        key: requestKey,
                        status: 'error',
                        data: null,
                    });
                }
            });

        return () => {
            active = false;
            controller.abort();
        };
    }, [requestKey]);

    const current = state.key === requestKey
        ? state
        : { status: 'loading', data: null };

    function detailLink(record) {
        if (!record.slug || resource === 'faqs') return null;

        try {
            publicReadPath(resource, record.slug);
            return `${descriptor.base}/${record.slug}`;
        } catch {
            return null;
        }
    }

    return (
        <section className="epr">
            <div className="epr__container">
                <header className="epr__heading">
                    {slug && (
                        <Link to={descriptor.base}>
                            Back to {descriptor.title}
                        </Link>
                    )}

                    <span>ECCOMIIMOS</span>
                    <h1>{descriptor.title}</h1>
                </header>

                {current.status === 'loading' ? (
                    <p role="status">Loading information...</p>
                ) : current.status === 'error' ? (
                    <div className="epr__notice" role="alert">
                        <p>
                            This information could not be loaded.
                            Please try again shortly.
                        </p>

                        <button
                            type="button"
                            onClick={() =>
                                setRevision(value => value + 1)
                            }
                        >
                            Try again
                        </button>
                    </div>
                ) : (
                    <>
                        {!current.data.records.length && (
                            <p className="epr__notice">
                                No published information is available.
                            </p>
                        )}

                        <div className={
                            slug
                                ? 'epr__grid epr__grid--detail'
                                : 'epr__grid'
                        }>
                            {current.data.records.map((record, index) => {
                                const link = detailLink(record);

                                return (
                                    <article
                                        className="epr__card"
                                        key={
                                            record.publicId ??
                                            record.slug ??
                                            index
                                        }
                                    >
                                        <RecordContent
                                            record={record}
                                            detail={Boolean(slug)}
                                        />

                                        {!slug && link && (
                                            <Link to={link}>
                                                View details
                                            </Link>
                                        )}
                                    </article>
                                );
                            })}
                        </div>

                        {current.data.pagination?.totalPages > 1 && (
                            <nav
                                className="epr__pagination"
                                aria-label="Public results pagination"
                            >
                                <button
                                    type="button"
                                    disabled={page <= 1}
                                    onClick={() =>
                                        setPage(value => value - 1)
                                    }
                                >
                                    Previous
                                </button>

                                <span>
                                    Page {page} of{' '}
                                    {current.data.pagination.totalPages}
                                </span>

                                <button
                                    type="button"
                                    disabled={
                                        page >=
                                            current.data.pagination.totalPages ||
                                        page >= 10000
                                    }
                                    onClick={() =>
                                        setPage(value => value + 1)
                                    }
                                >
                                    Next
                                </button>
                            </nav>
                        )}
                    </>
                )}
            </div>
        </section>
    );
}

export default function PublicResourceBoundary({
    resource,
    children,
}) {
    const { slug } = useParams();

    if (!publicReadsEnabled()) {
        return children;
    }

    return (
        <PublicResourcePage
            key={`${resource}:${slug ?? ''}`}
            resource={resource}
            slug={slug ?? null}
        />
    );
}