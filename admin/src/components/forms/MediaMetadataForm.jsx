import { useState } from 'react';
import { Save } from 'lucide-react';

import {
    formatFileSize,
} from '../../utils/management.utils.js';

import '../common/Management.css';
import './MediaMetadataForm.css';

export default function MediaMetadataForm({
    record,
    usage,
    onSave,
    onCancel,
}) {
    const [name, setName] = useState(record.name);
    const [alt, setAlt] = useState(record.alt);
    const [error, setError] = useState('');

    return (
        <form
            className="management-form media-metadata-form"
            onSubmit={event => {
                event.preventDefault();

                if (!name.trim() || !alt.trim()) {
                    setError('Name and alternative text are required.');
                    return;
                }

                onSave({
                    ...record,
                    name: name.trim(),
                    alt: alt.trim(),
                });
            }}
        >
            <img
                className="media-metadata-form__image"
                src={record.url}
                alt={record.alt}
            />

            <dl className="management-detail-grid">
                <div>
                    <dt>Source</dt>
                    <dd>{record.source}</dd>
                </div>

                <div>
                    <dt>Size</dt>
                    <dd>{formatFileSize(record.size)}</dd>
                </div>

                <div>
                    <dt>Linked properties</dt>
                    <dd>{usage}</dd>
                </div>
            </dl>

            <div className="admin-field">
                <label htmlFor="metadata-name">Image name</label>

                <input
                    id="metadata-name"
                    required
                    maxLength={180}
                    value={name}
                    onChange={event => setName(event.target.value)}
                />
            </div>

            <div className="admin-field">
                <label htmlFor="metadata-alt">Alternative text</label>

                <textarea
                    id="metadata-alt"
                    required
                    maxLength={250}
                    value={alt}
                    onChange={event => setAlt(event.target.value)}
                />
            </div>

            {error && (
                <div className="management-form__error" role="alert">
                    {error}
                </div>
            )}

            <div className="management-form__footer">
                <button
                    type="button"
                    className="admin-button admin-button--secondary"
                    onClick={onCancel}
                >
                    Cancel
                </button>

                <button
                    type="submit"
                    className="admin-button admin-button--primary"
                >
                    <Save size={16} />
                    Save preview
                </button>
            </div>
        </form>
    );
}
