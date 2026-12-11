import { ChevronLeft, ChevronRight } from 'lucide-react';

import './Pagination.css';

export default function Pagination({
    page,
    totalPages,
    onChange,
}) {
    if (totalPages <= 1) return null;

    const pages = Array.from(
        { length: totalPages },
        (_, index) => index + 1,
    ).filter(value =>
        value === 1 ||
        value === totalPages ||
        Math.abs(value - page) <= 2,
    );

    return (
        <nav className="pagination" aria-label="Pagination">
            <button
                type="button"
                disabled={page <= 1}
                onClick={() => onChange(page - 1)}
                aria-label="Previous page"
            >
                <ChevronLeft size={18} />
            </button>

            {pages.map((value, index) => (
                <span key={value}>
                    {index > 0 && value - pages[index - 1] > 1 && (
                        <span className="pagination__ellipsis">...</span>
                    )}

                    <button
                        type="button"
                        aria-current={value === page ? 'page' : undefined}
                        className={value === page ? 'is-current' : ''}
                        onClick={() => onChange(value)}
                    >
                        {value}
                    </button>
                </span>
            ))}

            <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => onChange(page + 1)}
                aria-label="Next page"
            >
                <ChevronRight size={18} />
            </button>
        </nav>
    );
}
