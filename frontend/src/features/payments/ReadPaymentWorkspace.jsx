import './ReadPaymentWorkspace.css';
import { useEffect, useState } from 'react';

import {
    workspaceError,
} from './payment-workspace.read.js';

function RecordSection({ section, prefix }) {
    return (
        <section className={`${prefix}-panel`}>
            <h2>{section.title}</h2>

            {section.description && (
                <p>{section.description}</p>
            )}

            {section.rows.length === 0 ? (
                <p>No records available.</p>
            ) : (
                <div className={`${prefix}-table-scroll`}>
                    <table className={`${prefix}-table`}>
                        <thead>
                            <tr>
                                {section.columns.map(column => (
                                    <th key={column} scope="col">
                                        {column}
                                    </th>
                                ))}
                            </tr>
                        </thead>

                        <tbody>
                            {section.rows.map((row, index) => (
                                <tr key={index}>
                                    {row.map((value, column) => (
                                        <td key={column}>
                                            {value}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}

export default function ReadPaymentWorkspace({
    api,
    scope,
    load,
    prefix,
}) {
    const [page, setPage] = useState(1);
    const [revision, setRevision] = useState(0);
    const [result, setResult] = useState(null);

    useEffect(() => {
        const controller = new AbortController();

        let current = true;

        async function execute() {
            try {
                const data = await load(
                    api,
                    controller.signal,
                    page,
                );

                if (current && !controller.signal.aborted) {
                    setResult({
                        api,
                        scope,
                        page,
                        revision,
                        data,
                        error: null,
                    });
                }
            } catch (error) {
                if (current && !controller.signal.aborted) {
                    setResult({
                        api,
                        scope,
                        page,
                        revision,
                        data: null,
                        error: workspaceError(error),
                    });
                }
            }
        }

        execute();

        return () => {
            current = false;
            controller.abort();
        };
    }, [api, scope, page, revision, load]);

    const active =
        result?.api === api &&
        result?.scope === scope &&
        result?.page === page &&
        result?.revision === revision
            ? result
            : null;

    if (!active) {
        return (
            <div
                className={`${prefix}-panel`}
                role="status"
                aria-live="polite"
            >
                Loading financial information...
            </div>
        );
    }

    if (active.error) {
        return (
            <div
                className={`${prefix}-panel`}
                role="alert"
            >
                <h2>Financial information unavailable</h2>
                <p>{active.error}</p>

                <button
                    type="button"
                    className={`${prefix}-secondary`}
                    onClick={() => setRevision(value => value + 1)}
                >
                    Try again
                </button>
            </div>
        );
    }

    const { data } = active;

    return (
        <div
            className={
                `${prefix === 'epw' ? prefix : 'epo-workspace'} ` +
                'payment-read-workspace'
            }
        >
            <header className={`${prefix}-panel`}>
                <h1>{data.title}</h1>
                <p>{data.description}</p>

                <button
                    type="button"
                    className={`${prefix}-secondary`}
                    onClick={() => setRevision(value => value + 1)}
                >
                    Refresh records
                </button>
            </header>

            {data.sections.map(section => (
                <RecordSection
                    key={section.title}
                    section={section}
                    prefix={prefix}
                />
            ))}

            <nav
                className={`${prefix}-panel payment-read-pagination`}
                aria-label="Financial record pagination"
            >
                <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage(value => value - 1)}
                >
                    Previous
                </button>

                <span>
                    Page {page} of {data.totalPages}
                </span>

                <button
                    type="button"
                    disabled={page >= Math.min(100000, data.totalPages)}
                    onClick={() => setPage(value => value + 1)}
                >
                    Next
                </button>
            </nav>
        </div>
    );
}