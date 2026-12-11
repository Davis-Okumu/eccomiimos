import { ChevronLeft, ChevronRight } from 'lucide-react';

import './Management.css';

export default function ManagementPagination({
    page,
    total,
    pageSize = 10,
    onChange,
}) {
    const pages = Math.max(1, Math.ceil(total / pageSize));

    return (
        <div className="management-pagination">
            <span>
                {total
                    ? `${(page - 1) * pageSize + 1}-${Math.min(
                        page * pageSize,
                        total,
                    )} of ${total} records`
                    : '0 records'}
            </span>

            <div>
                <button
                    type="button"
                    aria-label="Previous page"
                    disabled={page <= 1}
                    onClick={() => onChange(page - 1)}
                >
                    <ChevronLeft size={17} />
                </button>

                <span>Page {page} of {pages}</span>

                <button
                    type="button"
                    aria-label="Next page"
                    disabled={page >= pages}
                    onClick={() => onChange(page + 1)}
                >
                    <ChevronRight size={17} />
                </button>
            </div>
        </div>
    );
}
