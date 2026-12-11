import { useState } from 'react';
import { X, Save, Eye } from 'lucide-react';

import { useContentPreview } from '../../hooks/useContentPreview.js';
import { usePropertyPreview } from '../../hooks/usePropertyPreview.js';

import { createPreviewId } from '../../utils/management.utils.js';

import { contentModules } from
    '../../features/content/content.constants.js';

import {
    createContentSlug,
    availableContentStatuses,
} from '../../features/content/content.utils.js';

import ContentMediaSelector from './ContentMediaSelector.jsx';
import ContentSeoPreview from '../common/ContentSeoPreview.jsx';

import './ContentRecordForm.css';

export default function ContentRecordForm({
    type,
    record,
    onClose,
}) {
    const content = useContentPreview();
    const { media } = usePropertyPreview();
    const config = contentModules[type];

    const [values, setValues] = useState(() => ({
        ...Object.fromEntries(
            config.fields.map(field => [
                field.name,
                field.type === 'checkbox'
                    ? false
                    : field.type === 'number'
                        ? field.min || 0
                        : '',
            ]),
        ),
        status: config.statuses[0],
        ...record,
    }));

    const [manualSlug, setManualSlug] = useState(Boolean(record));
    const [preview, setPreview] = useState(false);
    const [error, setError] = useState('');

    function change(name, value) {
        setValues(current => {
            const next = {
                ...current,
                [name]: value,
            };

            if (
                name === 'title' &&
                !manualSlug &&
                Object.hasOwn(next, 'slug')
            ) {
                next.slug = createContentSlug(value);
            }

            return next;
        });

        setError('');
    }

    function submit(event) {
        event.preventDefault();

        const next = {
            ...values,
            id: record?.id || createPreviewId(type),
        };

        for (const field of config.fields) {
            if (typeof next[field.name] === 'string') {
                next[field.name] = next[field.name].trim();
            }

            if (field.type === 'number') {
                next[field.name] = Number(next[field.name]);
            }
        }

        const result = content.save(type, next, media);

        if (result) {
            setError(result);
            return;
        }

        onClose();
    }

    const supportsSeo = ['articles', 'pages'].includes(type);

    return (
        <form className="content-editor" onSubmit={submit}>
            <header className="content-editor-header">
                <div>
                    <span className="content-eyebrow">
                        Website management
                    </span>

                    <h2>
                        {record ? 'Edit' : 'Create'} {config.singular.toLowerCase()}
                    </h2>
                </div>

                <button
                    type="button"
                    className="content-icon-button"
                    aria-label="Close editor"
                    onClick={onClose}
                >
                    <X size={21} />
                </button>
            </header>

            <div className="content-notice">
                Changes affect temporary development content only.
                Nothing is published to the live website.
            </div>

            <div className="content-editor-grid">
                {config.fields.map(field => {
                    if (field.type === 'media') return null;

                    const wide =
                        field.type === 'textarea' ||
                        field.type === 'checkbox';

                    return (
                        <label
                            key={field.name}
                            className={wide ? 'content-wide' : ''}
                        >
                            <span>
                                {field.label}
                                {field.required ? ' *' : ''}
                            </span>

                            {field.type === 'checkbox' ? (
                                <div className="content-checkbox">
                                    <input
                                        type="checkbox"
                                        checked={Boolean(values[field.name])}
                                        onChange={event =>
                                            change(
                                                field.name,
                                                event.target.checked,
                                            )
                                        }
                                    />

                                    <span>
                                        Permission to publish this feedback
                                        has been obtained.
                                    </span>
                                </div>
                            ) : field.type === 'category' ? (
                                <select
                                    required={field.required}
                                    value={values[field.name]}
                                    onChange={event =>
                                        change(field.name, event.target.value)
                                    }
                                >
                                    <option value="">Select category</option>

                                    {content.records.categories.map(item => (
                                        <option key={item.id} value={item.id}>
                                            {item.title}
                                            {item.status === 'inactive'
                                                ? ' (inactive)'
                                                : ''}
                                        </option>
                                    ))}
                                </select>
                            ) : field.options ? (
                                <select
                                    required={field.required}
                                    value={values[field.name]}
                                    onChange={event =>
                                        change(field.name, event.target.value)
                                    }
                                >
                                    <option value="">Select option</option>

                                    {field.options.map(option => (
                                        <option key={option} value={option}>
                                            {option}
                                        </option>
                                    ))}
                                </select>
                            ) : field.type === 'textarea' ? (
                                <>
                                    <textarea
                                        required={field.required}
                                        rows={field.rows || 4}
                                        maxLength={field.maxLength}
                                        value={values[field.name]}
                                        onChange={event =>
                                            change(field.name, event.target.value)
                                        }
                                    />

                                    <small>
                                        {String(values[field.name] || '').length}
                                        /{field.maxLength}
                                    </small>
                                </>
                            ) : (
                                <input
                                    required={field.required}
                                    type={field.type || 'text'}
                                    min={field.min}
                                    max={field.max}
                                    step={field.type === 'number' ? 1 : undefined}
                                    maxLength={field.maxLength}
                                    value={values[field.name]}
                                    onChange={event => {
                                        if (field.name === 'slug') {
                                            setManualSlug(true);
                                        }

                                        change(
                                            field.name,
                                            event.target.value,
                                        );
                                    }}
                                />
                            )}
                        </label>
                    );
                })}

                <label>
                    <span>Publication status</span>

                    <select
                        value={values.status}
                        onChange={event =>
                            change('status', event.target.value)
                        }
                    >
                        {availableContentStatuses(type, record)
                            .map(status => (
                                <option key={status} value={status}>
                                    {status}
                                </option>
                            ))}
                    </select>
                </label>
            </div>

            {config.fields.some(field => field.type === 'media') && (
                <ContentMediaSelector
                    value={values.mediaId}
                    onChange={value => change('mediaId', value)}
                />
            )}

            {supportsSeo && (
                <ContentSeoPreview values={values} type={type} />
            )}

            {values.body && (
                <section className="content-inline-preview">
                    <button
                        type="button"
                        className="content-secondary"
                        onClick={() => setPreview(current => !current)}
                    >
                        <Eye size={17} />
                        {preview ? 'Hide content preview' : 'Preview content'}
                    </button>

                    {preview && (
                        <article>
                            <h2>{values.title}</h2>

                            {values.excerpt && <p>{values.excerpt}</p>}

                            <div>{values.body}</div>
                        </article>
                    )}
                </section>
            )}

            {error && (
                <p className="content-error" role="alert">
                    {error}
                </p>
            )}

            <footer className="content-editor-footer">
                <button
                    type="button"
                    className="content-secondary"
                    onClick={onClose}
                >
                    Cancel
                </button>

                <button type="submit" className="content-primary">
                    <Save size={17} /> Save preview
                </button>
            </footer>
        </form>
    );
}