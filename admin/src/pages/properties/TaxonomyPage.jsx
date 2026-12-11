import { useEffect, useState } from 'react';

import {
    CheckCircle2,
    Pencil,
    Plus,
    Power,
} from 'lucide-react';

import toast from 'react-hot-toast';

import PageHeader from '../../components/common/PageHeader.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import ManagementToolbar from '../../components/common/ManagementToolbar.jsx';
import ManagementStats from '../../components/common/ManagementStats.jsx';
import ManagementPagination from '../../components/common/ManagementPagination.jsx';
import ManagementDialog from '../../components/common/ManagementDialog.jsx';
import TaxonomyForm from '../../components/forms/TaxonomyForm.jsx';
import EmptyState from '../../components/feedback/EmptyState.jsx';

import { usePropertyPreview } from '../../hooks/usePropertyPreview.js';

import {
    taxonomyConfig,
} from '../../features/properties/taxonomy.config.js';

import {
    matchesSearch,
} from '../../utils/management.utils.js';

import './TaxonomyPage.css';

export default function TaxonomyPage({ type }) {
    const config = taxonomyConfig[type];
    const store = usePropertyPreview();

    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('');
    const [page, setPage] = useState(1);
    const [dialog, setDialog] = useState(null);

    const records = store[config.collection];

    useEffect(() => {
        document.title = `${config.title} | ECCOMIIMOS Admin`;
    }, [config.title]);

    function usage(id) {
        return store.properties.filter(item => {
            if (type === 'categories') return item.categoryId === id;
            if (type === 'locations') return item.locationId === id;

            return item.amenityIds.includes(id);
        });
    }

    function save(record) {
        if (!store.enabled) return;

        if (
            !record.active &&
            usage(record.id).some(
                item => item.publication === 'published',
            )
        ) {
            toast.error(
                'This record is used by published properties. Update those listings first.',
            );

            return;
        }

        store[config.save](record);
        setDialog(null);

        toast.success('Temporary preview record updated.');
    }

    const filtered = records
        .filter(item =>
            matchesSearch(search, [
                item.name,
                item.slug,
                item.region,
                item.description,
            ]) &&
            (
                !status ||
                item.active === (status === 'active')
            ),
        )
        .sort((a, b) => a.name.localeCompare(b.name));

    const currentPage = Math.min(
        page,
        Math.max(1, Math.ceil(filtered.length / 10)),
    );

    const visible = filtered.slice(
        (currentPage - 1) * 10,
        currentPage * 10,
    );

    return (
        <div className="taxonomy-management">
            <PageHeader
                eyebrow="Real estate management"
                title={config.title}
                description={config.description}
            >
                <button
                    type="button"
                    className="admin-button admin-button--primary"
                    disabled={!store.enabled}
                    onClick={() => setDialog({ type: 'create' })}
                >
                    <Plus size={17} />
                    Add {config.singular}
                </button>
            </PageHeader>

            <ManagementStats
                items={[
                    {
                        label: 'Total records',
                        value: records.length,
                        icon: config.icon,
                    },
                    {
                        label: 'Active',
                        value: records.filter(item => item.active).length,
                        icon: CheckCircle2,
                    },
                    {
                        label: 'Inactive',
                        value: records.filter(item => !item.active).length,
                        icon: Power,
                    },
                ]}
            />

            <section className="admin-card">
                <ManagementToolbar
                    search={search}
                    placeholder={`Search ${config.title.toLowerCase()}...`}
                    onSearch={value => {
                        setSearch(value);
                        setPage(1);
                    }}
                >
                    <select
                        aria-label="Filter by status"
                        value={status}
                        onChange={event => {
                            setStatus(event.target.value);
                            setPage(1);
                        }}
                    >
                        <option value="">All statuses</option>
                        <option value="active">Active</option>
                        <option value="inactive">Inactive</option>
                    </select>
                </ManagementToolbar>

                {visible.length ? (
                    <div className="management-table-wrap">
                        <table className="management-table">
                            <thead>
                                <tr>
                                    <th scope="col">Name</th>

                                    {config.hasSlug && (
                                        <th scope="col">Slug</th>
                                    )}

                                    {config.hasRegion && (
                                        <th scope="col">Region</th>
                                    )}

                                    <th scope="col">Properties</th>
                                    <th scope="col">Status</th>
                                    <th scope="col">Actions</th>
                                </tr>
                            </thead>

                            <tbody>
                                {visible.map(item => (
                                    <tr key={item.id}>
                                        <td>
                                            <div className="management-record">
                                                <div className="taxonomy-management__icon">
                                                    <config.icon size={20} />
                                                </div>

                                                <div>
                                                    <strong>{item.name}</strong>

                                                    {item.description && (
                                                        <small>
                                                            {item.description}
                                                        </small>
                                                    )}
                                                </div>
                                            </div>
                                        </td>

                                        {config.hasSlug && <td>{item.slug}</td>}
                                        {config.hasRegion && <td>{item.region}</td>}

                                        <td>{usage(item.id).length}</td>

                                        <td>
                                            <StatusBadge
                                                status={item.active
                                                    ? 'active'
                                                    : 'inactive'}
                                            />
                                        </td>

                                        <td>
                                            <div className="management-actions">
                                                <button
                                                    type="button"
                                                    className="management-icon-button"
                                                    title="Edit record"
                                                    aria-label={`Edit ${item.name}`}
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
                                                    title={item.active
                                                        ? 'Deactivate'
                                                        : 'Activate'}
                                                    aria-label={`${item.active
                                                        ? 'Deactivate'
                                                        : 'Activate'} ${item.name}`}
                                                    onClick={() =>
                                                        setDialog({
                                                            type: 'toggle',
                                                            record: item,
                                                        })
                                                    }
                                                >
                                                    <Power size={16} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <EmptyState
                        icon={config.icon}
                        title="No matching records"
                        description="Adjust your search or add a new preview record."
                    />
                )}

                <ManagementPagination
                    page={currentPage}
                    total={filtered.length}
                    onChange={setPage}
                />
            </section>

            {dialog && (
                <ManagementDialog
                    title={
                        dialog.type === 'toggle'
                            ? `${dialog.record.active
                                ? 'Deactivate'
                                : 'Activate'} ${config.singular}`
                            : `${dialog.type === 'create'
                                ? 'Add'
                                : 'Edit'} ${config.singular}`
                    }
                    description="Changes affect only this preview session."
                    onClose={() => setDialog(null)}
                >
                    {dialog.type === 'toggle' ? (
                        <div className="management-form">
                            <p>
                                Change the activation status of
                                {' '}{dialog.record.name}?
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
                                    onClick={() =>
                                        save({
                                            ...dialog.record,
                                            active: !dialog.record.active,
                                        })
                                    }
                                >
                                    Confirm change
                                </button>
                            </div>
                        </div>
                    ) : (
                        <TaxonomyForm
                            config={config}
                            record={dialog.record}
                            records={records}
                            onSave={save}
                            onCancel={() => setDialog(null)}
                        />
                    )}
                </ManagementDialog>
            )}
        </div>
    );
}
