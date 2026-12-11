import { useState } from 'react';
import { Save } from 'lucide-react';

import {
    createPreviewId,
    slugify,
} from '../../utils/management.utils.js';

import '../common/Management.css';
import './TaxonomyForm.css';

export default function TaxonomyForm({
    config,
    record,
    records,
    onSave,
    onCancel,
}) {
    const [form, setForm] = useState({
        name: '',
        slug: '',
        region: '',
        description: '',
        active: true,
        ...record,
    });

    const [error, setError] = useState('');

    function change(name, value) {
        setError('');

        setForm(current => ({
            ...current,
            [name]: value,
        }));
    }

    function submit(event) {
        event.preventDefault();

        const name = form.name.trim();
        const slug = slugify(form.slug || name);
        const region = form.region.trim();

        if (!name || (config.hasSlug && !slug)) {
            setError('Enter a valid name.');
            return;
        }

        if (config.hasRegion && !region) {
            setError('Enter a valid county or region.');
            return;
        }

        const duplicate = records.some(item =>
            item.id !== record?.id &&
            (
                (
                    item.name.toLowerCase() === name.toLowerCase() &&
                    (
                        !config.hasRegion ||
                        item.region?.toLowerCase() === region.toLowerCase()
                    )
                ) ||
                (config.hasSlug && item.slug === slug)
            ),
        );

        if (duplicate) {
            setError('A matching record already exists.');
            return;
        }

        onSave({
            id: record?.id || createPreviewId(config.singular),
            name,
            active: form.active,

            ...(config.hasSlug ? { slug } : {}),
            ...(config.hasRegion ? { region } : {}),

            ...(config.hasDescription
                ? { description: form.description.trim() }
                : {}),
        });
    }

    return (
        <form
            className="management-form taxonomy-form"
            onSubmit={submit}
        >
            <div className="admin-field">
                <label htmlFor="taxonomy-name">Name</label>

                <input
                    id="taxonomy-name"
                    required
                    maxLength={120}
                    value={form.name}
                    onChange={event =>
                        change('name', event.target.value)
                    }
                />
            </div>

            {config.hasSlug && (
                <div className="admin-field">
                    <label htmlFor="taxonomy-slug">URL slug</label>

                    <input
                        id="taxonomy-slug"
                        maxLength={140}
                        value={form.slug}
                        placeholder={slugify(form.name)}
                        onChange={event =>
                            change('slug', event.target.value)
                        }
                    />
                </div>
            )}

            {config.hasRegion && (
                <div className="admin-field">
                    <label htmlFor="taxonomy-region">
                        County or region
                    </label>

                    <input
                        id="taxonomy-region"
                        required
                        maxLength={120}
                        value={form.region}
                        onChange={event =>
                            change('region', event.target.value)
                        }
                    />
                </div>
            )}

            {config.hasDescription && (
                <div className="admin-field">
                    <label htmlFor="taxonomy-description">
                        Description
                    </label>

                    <textarea
                        id="taxonomy-description"
                        maxLength={2000}
                        value={form.description}
                        onChange={event =>
                            change('description', event.target.value)
                        }
                    />
                </div>
            )}

            <label className="management-checkbox">
                <input
                    type="checkbox"
                    checked={form.active}
                    onChange={event =>
                        change('active', event.target.checked)
                    }
                />

                Active and available for selection
            </label>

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
