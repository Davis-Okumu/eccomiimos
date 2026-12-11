import { Search, X } from 'lucide-react';

import './Management.css';

export default function ManagementToolbar({
    search,
    onSearch,
    placeholder = 'Search records...',
    children,
}) {
    return (
        <div className="management-toolbar">
            <div className="management-search">
                <Search size={18} />

                <input
                    type="search"
                    aria-label={placeholder}
                    placeholder={placeholder}
                    value={search}
                    onChange={event =>
                        onSearch(event.target.value)
                    }
                />

                {search && (
                    <button
                        type="button"
                        aria-label="Clear search"
                        onClick={() => onSearch('')}
                    >
                        <X size={16} />
                    </button>
                )}
            </div>

            <div className="management-toolbar__filters">
                {children}
            </div>
        </div>
    );
}
