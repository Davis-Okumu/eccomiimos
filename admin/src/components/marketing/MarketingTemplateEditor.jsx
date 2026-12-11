import { useState } from 'react';
import {
    Plus,
    Trash2,
    ArrowUp,
    ArrowDown,
    Save,
    X,
} from 'lucide-react';

import { blockTypes } from '../../features/marketing/marketing.constants.js';
import { marketingId } from '../../features/marketing/marketing.utils.js';
import MarketingEmailPreview from './MarketingEmailPreview.jsx';

export default function MarketingTemplateEditor({
    initial,
    onSave,
    onClose,
}) {
    const [values, setValues] = useState(() =>
        structuredClone(initial || {
            name: '',
            subject: '',
            blocks: [
                { id: marketingId(), type: 'heading', text: '' },
                { id: marketingId(), type: 'text', text: '' },
            ],
        })
    );

    const [error, setError] = useState('');

    function change(field, value) {
        setValues(previous => ({ ...previous, [field]: value }));
    }

    function changeBlock(id, field, value) {
        setValues(previous => ({
            ...previous,
            blocks: previous.blocks.map(block =>
                block.id === id ? { ...block, [field]: value } : block
            ),
        }));
    }

    function addBlock(type) {
        if (values.blocks.length >= 50) return;

        change('blocks', [
            ...values.blocks,
            { id: marketingId(), type, text: '', url: '' },
        ]);
    }

    function moveBlock(index, direction) {
        const target = index + direction;

        if (target < 0 || target >= values.blocks.length) return;

        const blocks = [...values.blocks];

        [blocks[index], blocks[target]] = [blocks[target], blocks[index]];

        change('blocks', blocks);
    }

    function submit(event) {
        event.preventDefault();

        const result = onSave(values);

        if (result) {
            setError(result);
        } else {
            onClose();
        }
    }

    return (
        <section className="mk-panel">
            <div className="mk-panel-header">
                <div>
                    <span className="mk-eyebrow">EMAIL DESIGN STUDIO</span>
                    <h2>{initial?.id ? 'Edit template' : 'Create template'}</h2>
                </div>

                <button
                    className="mk-icon-button"
                    type="button"
                    onClick={onClose}
                    aria-label="Close editor"
                >
                    <X size={20} />
                </button>
            </div>

            <div className="mk-composer-grid">
                <form onSubmit={submit} className="mk-form">
                    <label>
                        Template name
                        <input
                            required
                            maxLength={150}
                            value={values.name}
                            onChange={event => change('name', event.target.value)}
                        />
                    </label>

                    <label>
                        Email subject
                        <input
                            required
                            maxLength={200}
                            value={values.subject}
                            onChange={event => change('subject', event.target.value)}
                        />
                    </label>

                    <div className="mk-block-palette">
                        {blockTypes.map(([type, label]) => (
                            <button
                                key={type}
                                type="button"
                                className="mk-secondary"
                                disabled={values.blocks.length >= 50}
                                onClick={() => addBlock(type)}
                            >
                                <Plus size={14} /> {label}
                            </button>
                        ))}
                    </div>

                    {values.blocks.map((block, index) => (
                        <div className="mk-content-block" key={block.id}>
                            <div className="mk-block-header">
                                <strong>{index + 1}. {block.type}</strong>

                                <div className="mk-actions">
                                    <button
                                        type="button"
                                        aria-label="Move block up"
                                        disabled={index === 0}
                                        onClick={() => moveBlock(index, -1)}
                                    >
                                        <ArrowUp size={15} />
                                    </button>

                                    <button
                                        type="button"
                                        aria-label="Move block down"
                                        disabled={index === values.blocks.length - 1}
                                        onClick={() => moveBlock(index, 1)}
                                    >
                                        <ArrowDown size={15} />
                                    </button>

                                    <button
                                        type="button"
                                        aria-label="Remove block"
                                        onClick={() => change(
                                            'blocks',
                                            values.blocks.filter(item => item.id !== block.id)
                                        )}
                                    >
                                        <Trash2 size={15} />
                                    </button>
                                </div>
                            </div>

                            {block.type !== 'divider' && (
                                <label>
                                    {block.type === 'image' ? 'Image description' : 'Content'}
                                    <textarea
                                        rows={block.type === 'text' ? 5 : 2}
                                        maxLength={10000}
                                        value={block.text || ''}
                                        onChange={event => changeBlock(
                                            block.id, 'text', event.target.value
                                        )}
                                    />
                                </label>
                            )}

                            {['image', 'button'].includes(block.type) && (
                                <label>
                                    HTTPS URL
                                    <input
                                        type="url"
                                        maxLength={2048}
                                        value={block.url || ''}
                                        onChange={event => changeBlock(
                                            block.id, 'url', event.target.value
                                        )}
                                    />
                                </label>
                            )}
                        </div>
                    ))}

                    {error && <p className="mk-error" role="alert">{error}</p>}

                    <div className="mk-actions">
                        <button className="mk-primary" type="submit">
                            <Save size={16} /> Save preview template
                        </button>

                        <button
                            className="mk-secondary"
                            type="button"
                            onClick={onClose}
                        >
                            Cancel
                        </button>
                    </div>
                </form>

                <MarketingEmailPreview template={values} />
            </div>
        </section>
    );
}