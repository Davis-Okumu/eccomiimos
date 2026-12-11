import { useState } from 'react';
import { Save, X, ImagePlus } from 'lucide-react';

import { useConstructionPreview } from '../../hooks/useConstructionPreview.js';
import { usePropertyPreview } from '../../hooks/usePropertyPreview.js';
import { constructionModules } from '../../features/construction/construction.constants.js';
import { createPreviewId } from '../../utils/management.utils.js';

import './ConstructionRecordForm.css';

export default function ConstructionRecordForm({
    type,
    record,
    onClose,
}) {
    const { records, save } = useConstructionPreview();
    const { media } = usePropertyPreview();
    const config = constructionModules[type];

    const [values, setValues] = useState(() => ({
        ...Object.fromEntries(
            config.fields.map(field => [field.name, '']),
        ),
        status: config.statuses[0],
        mediaIds: [],
        ...record,
    }));

    const [error, setError] = useState('');

    function change(name, value) {
        setValues(current => ({ ...current, [name]: value }));
        setError('');
    }

    function toggleMedia(id) {
        setValues(current => ({
            ...current,
            mediaIds: current.mediaIds.includes(id)
                ? current.mediaIds.filter(value => value !== id)
                : [...current.mediaIds, id],
        }));
    }

    function submit(event) {
        event.preventDefault();

        const next = {
            ...values,
            id: record?.id || createPreviewId(type),
            title: String(values.title || '').trim(),
            updatedAt: new Date().toISOString(),
        };

        if (!next.title) {
            setError('A name is required.');
            return;
        }

        for (const field of config.fields) {
            if (field.type === 'number') {
                next[field.name] =
                    values[field.name] === ''
                        ? null
                        : Number(values[field.name]);
            }
        }

        if (
            next.startDate && next.endDate &&
            next.endDate < next.startDate
        ) {
            setError('Completion date cannot precede the start date.');
            return;
        }

        if (
            type === 'milestones' &&
            !records.projects.some(item => item.id === next.projectId)
        ) {
            setError('Select an existing project.');
            return;
        }

        if (next.status === 'completed' && 'progress' in next) {
            next.progress = 100;
        }

        if (
            'progress' in next &&
            next.status !== 'completed' &&
            next.progress === 100
        ) {
            setError('Select Completed for a record with 100% progress.');
            return;
        }

        save(type, next);
        onClose();
    }

    return (
        <form className="construction-editor" onSubmit={submit}>
            <div className="construction-editor__header">
                <div>
                    <span>Development preview</span>
                    <h2>{record ? 'Edit' : 'Create'} {config.singular.toLowerCase()}</h2>
                </div>
                <button type="button" onClick={onClose} aria-label="Close">
                    <X size={21} />
                </button>
            </div>

            <div className="construction-editor__fields">
                {config.fields.map(field => {
                    const options = field.type === 'category'
                        ? records.categories
                        : field.type === 'project'
                            ? records.projects
                            : null;

                    return (
                        <label
                            key={field.name}
                            className={field.type === 'textarea' ? 'is-wide' : ''}
                        >
                            <span>{field.label}{field.required ? ' *' : ''}</span>

                            {options ? (
                                <select
                                    required={field.required}
                                    value={values[field.name] || ''}
                                    onChange={event => change(field.name, event.target.value)}
                                >
                                    <option value="">Select {field.label.toLowerCase()}</option>
                                    {options.map(item => (
                                        <option key={item.id} value={item.id}>
                                            {item.title}
                                        </option>
                                    ))}
                                </select>
                            ) : field.type === 'textarea' ? (
                                <textarea
                                    rows={4}
                                    required={field.required}
                                    maxLength={5000}
                                    value={values[field.name] ?? ''}
                                    onChange={event => change(field.name, event.target.value)}
                                />
                            ) : (
                                <input
                                    type={field.type || 'text'}
                                    required={field.required}
                                    min={field.min}
                                    max={field.max}
                                    maxLength={250}
                                    value={values[field.name] ?? ''}
                                    onChange={event => change(field.name, event.target.value)}
                                />
                            )}
                        </label>
                    );
                })}

                <label>
                    <span>Status</span>
                    <select
                        value={values.status}
                        onChange={event => change('status', event.target.value)}
                    >
                        {config.statuses.map(status => (
                            <option key={status} value={status}>
                                {status.replaceAll('-', ' ')}
                            </option>
                        ))}
                    </select>
                </label>
            </div>

            {['services', 'projects'].includes(type) && (
                <section className="construction-editor__gallery">
                    <h3><ImagePlus size={18} /> Media gallery</h3>
                    <p>Select images from the existing media library.</p>

                    {!media.length && <p>No media is available.</p>}

                    <div className="construction-editor__images">
                        {media.map(item => (
                            <button
                                key={item.id}
                                type="button"
                                aria-pressed={values.mediaIds.includes(item.id)}
                                className={values.mediaIds.includes(item.id) ? 'is-selected' : ''}
                                onClick={() => toggleMedia(item.id)}
                            >
                                <img src={item.url} alt={item.altText || item.title || 'Media preview'} />
                                <span>{item.title || item.name || 'Image'}</span>
                            </button>
                        ))}
                    </div>
                </section>
            )}

            {error && <p role="alert" className="construction-editor__error">{error}</p>}

            <div className="construction-editor__footer">
                <button type="button" onClick={onClose}>Cancel</button>
                <button type="submit" className="construction-primary">
                    <Save size={17} /> Save preview
                </button>
            </div>
        </form>
    );
}