import { useEffect, useState } from 'react';

import {
    Grid2X2,
    Images,
    List,
    Pencil,
    Trash2,
    Upload,
} from 'lucide-react';

import toast from 'react-hot-toast';

import PageHeader from '../../components/common/PageHeader.jsx';
import ManagementToolbar from '../../components/common/ManagementToolbar.jsx';
import ManagementDialog from '../../components/common/ManagementDialog.jsx';
import ManagementPagination from '../../components/common/ManagementPagination.jsx';
import ManagementStats from '../../components/common/ManagementStats.jsx';
import EmptyState from '../../components/feedback/EmptyState.jsx';
import MediaUploadForm from '../../components/forms/MediaUploadForm.jsx';
import MediaMetadataForm from '../../components/forms/MediaMetadataForm.jsx';

import { usePropertyPreview } from '../../hooks/usePropertyPreview.js';

import {
    formatFileSize,
    matchesSearch,
} from '../../utils/management.utils.js';

import './MediaPage.css';

export default function MediaPage() {
    const store = usePropertyPreview();

    const [search, setSearch] = useState('');
    const [source, setSource] = useState('');
    const [layout, setLayout] = useState('grid');
    const [page, setPage] = useState(1);
    const [dialog, setDialog] = useState(null);

    useEffect(() => {
        document.title = 'Media Library | ECCOMIIMOS Admin';
    }, []);

    function usage(id) {
        return store.properties.filter(
            item => item.mediaIds.includes(id),
        ).length;
    }

    const filtered = store.media
        .filter(item =>
            matchesSearch(search, [item.name, item.alt]) &&
            (!source || item.source === source),
        )
        .sort((a, b) => a.name.localeCompare(b.name));

    const currentPage = Math.min(
        page,
        Math.max(1, Math.ceil(filtered.length / 12)),
    );

    const visible = filtered.slice(
        (currentPage - 1) * 12,
        currentPage * 12,
    );

    function upload(record, file) {
        if (store.media.length >= 30) {
            toast.error('The preview library is limited to 30 images.');
            return;
        }

        const localBytes = store.media
            .filter(item => item.source === 'local-preview')
            .reduce((sum, item) => sum + (item.size || 0), 0);

        if (localBytes + file.size > 50 * 1024 * 1024) {
            toast.error('The preview library has reached its 50 MB limit.');
            return;
        }

        store.addMedia(record, file);
        setDialog(null);
        setPage(1);

        toast.success('Image added to temporary preview library.');
    }

    function remove(record) {
        if (!store.removeMedia(record.id)) {
            toast.error('Remove this image from linked properties first.');
            return;
        }

        setDialog(null);
        toast.success('Image removed from preview library.');
    }

    return (
        <div className="media-management">
            <PageHeader
                eyebrow="Website management"
                title="Media library"
                description="Organize property photography and website images."
            >
                <button
                    type="button"
                    className="admin-button admin-button--primary"
                    disabled={!store.enabled}
                    onClick={() => setDialog({ type: 'upload' })}
                >
                    <Upload size={17} />
                    Add images
                </button>
            </PageHeader>

            <ManagementStats
                items={[
                    {
                        label: 'Total images',
                        value: store.media.length,
                        icon: Images,
                    },
                    {
                        label: 'Linked images',
                        value: store.media.filter(
                            item => usage(item.id) > 0,
                        ).length,
                    },
                    {
                        label: 'Local preview images',
                        value: store.media.filter(
                            item => item.source === 'local-preview',
                        ).length,
                    },
                ]}
            />

            <section className="admin-card">
                <ManagementToolbar
                    search={search}
                    placeholder="Search media..."
                    onSearch={value => {
                        setSearch(value);
                        setPage(1);
                    }}
                >
                    <select
                        aria-label="Filter media source"
                        value={source}
                        onChange={event => {
                            setSource(event.target.value);
                            setPage(1);
                        }}
                    >
                        <option value="">All sources</option>
                        <option value="illustrative">Illustrative</option>
                        <option value="local-preview">Local preview</option>
                    </select>

                    <div className="media-management__layout">
                        <button
                            type="button"
                            aria-label="Grid layout"
                            aria-pressed={layout === 'grid'}
                            onClick={() => setLayout('grid')}
                        >
                            <Grid2X2 size={18} />
                        </button>

                        <button
                            type="button"
                            aria-label="List layout"
                            aria-pressed={layout === 'list'}
                            onClick={() => setLayout('list')}
                        >
                            <List size={18} />
                        </button>
                    </div>
                </ManagementToolbar>

                {visible.length ? (
                    <div
                        className={`media-management__items media-management__items--${layout}`}
                    >
                        {visible.map(item => (
                            <article
                                key={item.id}
                                className="media-management__item"
                            >
                                <button
                                    type="button"
                                    className="media-management__image"
                                    aria-label={`View ${item.name}`}
                                    onClick={() =>
                                        setDialog({
                                            type: 'edit',
                                            record: item,
                                        })
                                    }
                                >
                                    <img
                                        src={item.url}
                                        alt={item.alt}
                                        loading="lazy"
                                    />
                                </button>

                                <div className="media-management__body">
                                    <h3>{item.name}</h3>

                                    <p>
                                        {formatFileSize(item.size)}
                                        {' / '}
                                        {usage(item.id)} linked properties
                                    </p>

                                    <span className="media-management__source">
                                        {item.source === 'illustrative'
                                            ? 'Illustrative image'
                                            : 'Temporary local image'}
                                    </span>

                                    <div className="management-actions">
                                        <button
                                            type="button"
                                            className="management-icon-button"
                                            aria-label={`Edit ${item.name}`}
                                            title="Edit metadata"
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
                                            aria-label={`Remove ${item.name}`}
                                            title={usage(item.id)
                                                ? 'Image is linked to properties'
                                                : 'Remove image'}
                                            disabled={usage(item.id) > 0}
                                            onClick={() =>
                                                setDialog({
                                                    type: 'remove',
                                                    record: item,
                                                })
                                            }
                                        >
                                            <Trash2 size={15} />
                                        </button>
                                    </div>
                                </div>
                            </article>
                        ))}
                    </div>
                ) : (
                    <EmptyState
                        icon={Images}
                        title="No matching images"
                        description="Adjust your search or add an image to the temporary library."
                    />
                )}

                <ManagementPagination
                    page={currentPage}
                    total={filtered.length}
                    pageSize={12}
                    onChange={setPage}
                />
            </section>

            {dialog && (
                <ManagementDialog
                    title={{
                        upload: 'Add image',
                        edit: 'Image details',
                        remove: 'Remove image',
                    }[dialog.type]}
                    description="Development preview only"
                    onClose={() => setDialog(null)}
                >
                    {dialog.type === 'upload' && (
                        <MediaUploadForm
                            onUpload={upload}
                            onCancel={() => setDialog(null)}
                        />
                    )}

                    {dialog.type === 'edit' && (
                        <MediaMetadataForm
                            record={dialog.record}
                            usage={usage(dialog.record.id)}
                            onSave={record => {
                                store.saveMedia(record);
                                setDialog(null);
                                toast.success('Preview metadata updated.');
                            }}
                            onCancel={() => setDialog(null)}
                        />
                    )}

                    {dialog.type === 'remove' && (
                        <div className="management-form">
                            <p>
                                Remove {dialog.record.name} from
                                the temporary media library?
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
                                    onClick={() => remove(dialog.record)}
                                >
                                    Remove preview image
                                </button>
                            </div>
                        </div>
                    )}
                </ManagementDialog>
            )}
        </div>
    );
}
