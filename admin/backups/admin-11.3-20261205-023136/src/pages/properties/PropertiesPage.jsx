import { useEffect, useState } from 'react';
import {
    Archive,
    Eye,
    House,
    Pencil,
    Plus,
    RotateCcw,
    FileText,
    CheckCircle2,
    Bookmark,
} from 'lucide-react';

import toast from 'react-hot-toast';

import PageHeader from '../../components/common/PageHeader.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import ManagementStats from '../../components/common/ManagementStats.jsx';
import ManagementToolbar from '../../components/common/ManagementToolbar.jsx';
import ManagementPagination from '../../components/common/ManagementPagination.jsx';
import ManagementDialog from '../../components/common/ManagementDialog.jsx';
import PropertyRecordDetails from '../../components/common/PropertyRecordDetails.jsx';
import PropertyForm from '../../components/forms/PropertyForm.jsx';
import EmptyState from '../../components/feedback/EmptyState.jsx';

import { usePropertyPreview } from '../../hooks/usePropertyPreview.js';

import {
    formatMoney,
    matchesSearch,
} from '../../utils/management.utils.js';

import './PropertiesPage.css';

const pageSize = 10;

export default function PropertiesPage() {
    const store = usePropertyPreview();

    const [search, setSearch] = useState('');
    const [category, setCategory] = useState('');
    const [publication, setPublication] = useState('');
    const [availability, setAvailability] = useState('');
    const [sort, setSort] = useState('title');
    const [page, setPage] = useState(1);
    const [dialog, setDialog] = useState(null);

    useEffect(() => {
        document.title = 'Properties | ECCOMIIMOS Admin';
    }, []);

    const categoryName = id =>
        store.categories.find(item => item.id === id)?.name || '-';

    const locationName = id =>
        store.locations.find(item => item.id === id)?.name || '-';

    const filtered = store.properties
        .filter(item =>
            matchesSearch(search, [
                item.title,
                item.reference,
                categoryName(item.categoryId),
                locationName(item.locationId),
            ]) &&
            (!category || item.categoryId === category) &&
            (!publication || item.publication === publication) &&
            (!availability || item.availability === availability),
        )
        .sort((a, b) => {
            if (sort === 'price-asc' || sort === 'price-desc') {
                if (a.price === null && b.price === null) return 0;
                if (a.price === null) return 1;
                if (b.price === null) return -1;

                return sort === 'price-asc'
                    ? a.price - b.price
                    : b.price - a.price;
            }

            return a.title.localeCompare(b.title);
        });

    const currentPage = Math.min(
        page,
        Math.max(1, Math.ceil(filtered.length / pageSize)),
    );

    const records = filtered.slice(
        (currentPage - 1) * pageSize,
        currentPage * pageSize,
    );

    function filter(setter, value) {
        setter(value);
        setPage(1);
    }

    function save(record) {
        store.saveProperty(record);
        setDialog(null);
        toast.success('Temporary property preview updated.');
    }

    function archive(record) {
        store.saveProperty({
            ...record,
            publication: 'archived',
            featured: false,
        });

        setDialog(null);
        toast.success('Property archived in preview.');
    }

    const stats = [
        {
            label: 'Total listings',
            value: store.properties.length,
            icon: House,
        },
        {
            label: 'Published',
            value: store.properties.filter(
                item => item.publication === 'published',
            ).length,
            icon: CheckCircle2,
        },
        {
            label: 'Drafts',
            value: store.properties.filter(
                item => item.publication === 'draft',
            ).length,
            icon: FileText,
        },
        {
            label: 'Reserved',
            value: store.properties.filter(
                item => item.availability === 'reserved',
            ).length,
            icon: Bookmark,
        },
    ];

    return (
        <div className="properties-management">
            <PageHeader
                eyebrow="Real estate management"
                title="Properties"
                description="Manage listings, property information and availability."
            >
                <button
                    type="button"
                    className="admin-button admin-button--secondary"
                    onClick={() => setDialog({ type: 'reset' })}
                >
                    <RotateCcw size={16} />
                    Reset preview
                </button>

                <button
                    type="button"
                    className="admin-button admin-button--primary"
                    onClick={() => setDialog({ type: 'create' })}
                    disabled={!store.enabled}
                >
                    <Plus size={17} />
                    Add property
                </button>
            </PageHeader>

            <ManagementStats items={stats} />

            <section className="admin-card">
                <ManagementToolbar
                    search={search}
                    onSearch={value => filter(setSearch, value)}
                    placeholder="Search properties..."
                >
                    <select
                        aria-label="Filter by category"
                        value={category}
                        onChange={event =>
                            filter(setCategory, event.target.value)
                        }
                    >
                        <option value="">All categories</option>

                        {store.categories.map(item => (
                            <option key={item.id} value={item.id}>
                                {item.name}
                            </option>
                        ))}
                    </select>

                    <select
                        aria-label="Filter by publication"
                        value={publication}
                        onChange={event =>
                            filter(setPublication, event.target.value)
                        }
                    >
                        <option value="">All publications</option>
                        <option value="draft">Draft</option>
                        <option value="published">Published</option>
                        <option value="archived">Archived</option>
                    </select>

                    <select
                        aria-label="Filter by availability"
                        value={availability}
                        onChange={event =>
                            filter(setAvailability, event.target.value)
                        }
                    >
                        <option value="">All availability</option>
                        <option value="available">Available</option>
                        <option value="reserved">Reserved</option>
                        <option value="sold">Sold</option>
                        <option value="unavailable">Unavailable</option>
                    </select>

                    <select
                        aria-label="Sort properties"
                        value={sort}
                        onChange={event =>
                            filter(setSort, event.target.value)
                        }
                    >
                        <option value="title">Name A-Z</option>
                        <option value="price-asc">Lowest price</option>
                        <option value="price-desc">Highest price</option>
                    </select>
                </ManagementToolbar>

                {records.length ? (
                    <div className="management-table-wrap">
                        <table className="management-table">
                            <thead>
                                <tr>
                                    <th scope="col">Property</th>
                                    <th scope="col">Category</th>
                                    <th scope="col">Location</th>
                                    <th scope="col">Price</th>
                                    <th scope="col">Publication</th>
                                    <th scope="col">Availability</th>
                                    <th scope="col">Actions</th>
                                </tr>
                            </thead>

                            <tbody>
                                {records.map(item => {
                                    const image = store.media.find(
                                        media => media.id === item.mediaIds[0],
                                    );

                                    return (
                                        <tr key={item.id}>
                                            <td>
                                                <div className="management-record">
                                                    <div className="management-record__image">
                                                        {image ? (
                                                            <img
                                                                src={image.url}
                                                                alt={image.alt}
                                                                loading="lazy"
                                                            />
                                                        ) : (
                                                            <House size={22} />
                                                        )}
                                                    </div>

                                                    <div>
                                                        <strong>{item.title}</strong>
                                                        <small>{item.reference}</small>
                                                    </div>
                                                </div>
                                            </td>

                                            <td>{categoryName(item.categoryId)}</td>
                                            <td>{locationName(item.locationId)}</td>

                                            <td className="properties-management__price">
                                                {formatMoney(item.price)}
                                            </td>

                                            <td>
                                                <StatusBadge status={item.publication} />
                                            </td>

                                            <td>
                                                <StatusBadge status={item.availability} />
                                            </td>

                                            <td>
                                                <div className="management-actions">
                                                    <button
                                                        type="button"
                                                        className="management-icon-button"
                                                        title="View property"
                                                        aria-label={`View ${item.title}`}
                                                        onClick={() =>
                                                            setDialog({
                                                                type: 'view',
                                                                record: item,
                                                            })
                                                        }
                                                    >
                                                        <Eye size={16} />
                                                    </button>

                                                    <button
                                                        type="button"
                                                        className="management-icon-button"
                                                        title="Edit property"
                                                        aria-label={`Edit ${item.title}`}
                                                        onClick={() =>
                                                            setDialog({
                                                                type: 'edit',
                                                                record: item,
                                                            })
                                                        }
                                                    >
                                                        <Pencil size={15} />
                                                    </button>

                                                    <button
                                                        type="button"
                                                        className="management-icon-button"
                                                        title="Archive property"
                                                        aria-label={`Archive ${item.title}`}
                                                        disabled={item.publication === 'archived'}
                                                        onClick={() =>
                                                            setDialog({
                                                                type: 'archive',
                                                                record: item,
                                                            })
                                                        }
                                                    >
                                                        <Archive size={16} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <EmptyState
                        icon={House}
                        title="No matching properties"
                        description="Adjust your filters or create a property preview."
                    />
                )}

                <ManagementPagination
                    page={currentPage}
                    total={filtered.length}
                    pageSize={pageSize}
                    onChange={setPage}
                />
            </section>

            {dialog && (
                <ManagementDialog
                    wide={['create', 'edit', 'view'].includes(dialog.type)}
                    title={{
                        create: 'Add property',
                        edit: 'Edit property',
                        view: dialog.record?.title,
                        archive: 'Archive property',
                        reset: 'Reset property workspace',
                    }[dialog.type]}
                    description="Development preview only"
                    onClose={() => setDialog(null)}
                >
                    {['create', 'edit'].includes(dialog.type) && (
                        <PropertyForm
                            property={dialog.record}
                            onSave={save}
                            onCancel={() => setDialog(null)}
                        />
                    )}

                    {dialog.type === 'view' && (
                        <PropertyRecordDetails property={dialog.record} />
                    )}

                    {dialog.type === 'archive' && (
                        <div className="management-form">
                            <p>
                                Archive {dialog.record.title}?
                                This will not delete the record.
                            </p>

                            <div className="management-form__footer">
                                <button
                                    type="button"
                                    className="admin-button admin-button--secondary"
                                    onClick={() => setDialog(null)}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="button"
                                    className="admin-button admin-button--primary"
                                    onClick={() => archive(dialog.record)}
                                >
                                    Archive preview
                                </button>
                            </div>
                        </div>
                    )}

                    {dialog.type === 'reset' && (
                        <div className="management-form">
                            <p>
                                Reset all temporary properties,
                                categories, locations, amenities
                                and media to their original samples?
                            </p>

                            <div className="management-form__footer">
                                <button
                                    type="button"
                                    className="admin-button admin-button--secondary"
                                    onClick={() => setDialog(null)}
                                >
                                    Cancel
                                </button>

                                <button
                                    type="button"
                                    className="admin-button admin-button--primary"
                                    onClick={() => {
                                        store.resetPreview();
                                        setDialog(null);
                                        toast.success('Preview workspace reset.');
                                    }}
                                >
                                    Reset preview
                                </button>
                            </div>
                        </div>
                    )}
                </ManagementDialog>
            )}
        </div>
    );
}
