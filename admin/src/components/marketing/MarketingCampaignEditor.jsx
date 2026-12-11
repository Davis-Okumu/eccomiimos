import { useState } from 'react';

import {
    Save,
    Users,
    Plus,
    Trash2,
    ArrowUp,
    ArrowDown,
    Mail,
    FileText,
    LayoutTemplate,
    X,
} from 'lucide-react';

import { useMarketingPreview } from '../../hooks/useMarketingPreview.js';

import {
    audienceTypes,
    blockTypes,
} from '../../features/marketing/marketing.constants.js';

import {
    eligibleSubscribers,
    marketingId,
} from '../../features/marketing/marketing.utils.js';

import MarketingEmailPreview from './MarketingEmailPreview.jsx';

function createBlock(type, text = '', url = '') {
    return {
        id: marketingId(),
        type,
        text,
        url,
    };
}

function blankContent(kind) {
    return {
        name: '',
        subject: '',
        blocks: [
            createBlock(
                'heading',
                kind === 'newsletter'
                    ? 'Company news and updates'
                    : ''
            ),
            createBlock('text'),
        ],
    };
}

export default function MarketingCampaignEditor({
    initial,
    kind,
    onClose,
}) {
    const {
        data,
        enabled,
        saveComposedCampaign,
    } = useMarketingPreview();

    const newsletter = kind === 'newsletter';
    const noun = newsletter ? 'newsletter' : 'campaign';

    const [values, setValues] = useState(() => ({
        name: '',
        audience: 'confirmed_subscribers',
        ...initial,
        kind,
    }));

    const [content, setContent] = useState(() => {
        const template = data.templates.find(
            item => item.id === initial?.templateId
        );

        return template
            ? structuredClone(template)
            : blankContent(kind);
    });

    const [templateId, setTemplateId] = useState(
        initial?.templateId || ''
    );

    const [previewText, setPreviewText] = useState(
        initial?.previewText || ''
    );

    const [error, setError] = useState('');

    const recipients = eligibleSubscribers(
        data.subscribers,
        data.suppressions,
        values.audience
    );

    function change(field, value) {
        setValues(previous => ({
            ...previous,
            [field]: value,
        }));
    }

    function changeContent(field, value) {
        setContent(previous => ({
            ...previous,
            [field]: value,
        }));
    }

    function loadTemplate(id) {
        const template = data.templates.find(
            item => item.id === id
        );

        if (!id) {
            if (!window.confirm(
                'Replace the current email content with a blank design?'
            )) return;

            setTemplateId('');
            setContent(blankContent(kind));
            return;
        }

        if (!template) return;

        if (!window.confirm(
            'Replace the current email content with this template?'
        )) return;

        setTemplateId(id);

        setContent({
            ...structuredClone(template),
            blocks: template.blocks.map(block => ({
                ...block,
                id: marketingId(),
            })),
        });
    }

    function updateBlock(id, field, value) {
        setContent(previous => ({
            ...previous,
            blocks: previous.blocks.map(block =>
                block.id === id
                    ? { ...block, [field]: value }
                    : block
            ),
        }));
    }

    function addBlocks(blocks) {
        setContent(previous => {
            if (previous.blocks.length + blocks.length > 50) {
                return previous;
            }

            return {
                ...previous,
                blocks: [...previous.blocks, ...blocks],
            };
        });
    }

    function removeBlock(id) {
        setContent(previous => ({
            ...previous,
            blocks: previous.blocks.filter(
                block => block.id !== id
            ),
        }));
    }

    function moveBlock(index, direction) {
        setContent(previous => {
            const target = index + direction;

            if (target < 0 || target >= previous.blocks.length) {
                return previous;
            }

            const blocks = [...previous.blocks];

            [blocks[index], blocks[target]] = [
                blocks[target],
                blocks[index],
            ];

            return { ...previous, blocks };
        });
    }

    function insertSection(type) {
        const sections = {
            property: [
                createBlock('divider'),
                createBlock('heading', 'Featured property'),
                createBlock('text', 'Describe the property and its location.'),
            ],
            construction: [
                createBlock('divider'),
                createBlock('heading', 'Construction project update'),
                createBlock('text', 'Describe the project and its latest progress.'),
            ],
            article: [
                createBlock('divider'),
                createBlock('heading', 'Latest article'),
                createBlock('text', 'Write a short introduction to the article.'),
            ],
            announcement: [
                createBlock('heading', 'Company announcement'),
                createBlock('text', 'Write your announcement here.'),
            ],
        };

        addBlocks(sections[type] || []);
    }

    function submit(event) {
        event.preventDefault();
        setError('');

        if (!enabled) {
            setError('Development preview is disabled.');
            return;
        }

        const result = saveComposedCampaign(
            {
                ...values,
                name: values.name.trim(),
                previewText: previewText.trim(),
                kind,
            },
            {
                name: `${values.name.trim().slice(0, 130)} - content`,
                subject: content.subject.trim(),
                blocks: content.blocks,
            }
        );

        if (result) {
            setError(result);
            return;
        }

        onClose();
    }

    return (
        <section
            className="mk-panel mk-creation-studio"
            aria-label={`${noun} creation studio`}
        >
            <div className="mk-studio-heading">
                <div>
                    <span className="mk-eyebrow">
                        ECCOMIIMOS COMMUNICATIONS STUDIO
                    </span>

                    <h2>
                        {initial ? 'Edit' : 'Create'} {noun}
                    </h2>

                    <p>
                        Design your email, select an audience and
                        save your communication as a preview draft.
                    </p>
                </div>

                <button
                    type="button"
                    className="mk-secondary"
                    onClick={onClose}
                >
                    <X size={17} /> Close studio
                </button>
            </div>

            <div className="mk-composer-grid">
                <form className="mk-form" onSubmit={submit}>
                    <div className="mk-studio-section">
                        <div className="mk-section-heading">
                            <Mail size={20} />
                            <h3>01. Email information</h3>
                        </div>

                        <label>
                            {newsletter
                                ? 'Newsletter edition name'
                                : 'Campaign name'}

                            <input
                                required
                                maxLength={150}
                                placeholder={
                                    newsletter
                                        ? 'December company newsletter'
                                        : 'New property launch'
                                }
                                value={values.name}
                                onChange={event => change(
                                    'name',
                                    event.target.value
                                )}
                            />
                        </label>

                        <label>
                            Email subject

                            <input
                                required
                                maxLength={200}
                                placeholder="Write an engaging email subject"
                                value={content.subject}
                                onChange={event => changeContent(
                                    'subject',
                                    event.target.value
                                )}
                            />
                        </label>

                        <label>
                            Preview text

                            <input
                                maxLength={250}
                                value={previewText}
                                placeholder="Short text shown beside the subject"
                                onChange={event =>
                                    setPreviewText(event.target.value)
                                }
                            />
                        </label>

                        <div className="mk-sender-preview">
                            <strong>Sender</strong>
                            <span>ECCOMIIMOS</span>
                            <small>
                                Verified sender address will be configured
                                during backend integration.
                            </small>
                        </div>
                    </div>

                    <div className="mk-studio-section">
                        <div className="mk-section-heading">
                            <Users size={20} />
                            <h3>02. Audience</h3>
                        </div>

                        <label>
                            Recipient group

                            <select
                                value={values.audience}
                                onChange={event => change(
                                    'audience',
                                    event.target.value
                                )}
                            >
                                {audienceTypes.map(([value, label]) => (
                                    <option key={value} value={value}>
                                        {label}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <div className="mk-audience-summary">
                            <Users size={25} />

                            <div>
                                <strong>
                                    {recipients.length} eligible recipients
                                </strong>

                                <p>
                                    Confirmed consent and suppression
                                    checks applied.
                                </p>
                            </div>
                        </div>

                        {values.audience !== 'confirmed_subscribers' && (
                            <p className="mk-notice">
                                Custom audience segmentation is preview-only.
                            </p>
                        )}
                    </div>

                    <div className="mk-studio-section">
                        <div className="mk-section-heading">
                            <LayoutTemplate size={20} />
                            <h3>03. Email design</h3>
                        </div>

                        <label>
                            Start from an existing template

                            <select
                                value={templateId}
                                onChange={event =>
                                    loadTemplate(event.target.value)
                                }
                            >
                                <option value="">
                                    Start from scratch
                                </option>

                                {data.templates.map(template => (
                                    <option
                                        key={template.id}
                                        value={template.id}
                                    >
                                        {template.name}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <p className="mk-muted">
                            Template content is copied into your draft.
                            The original template remains unchanged.
                        </p>

                        <div className="mk-block-palette">
                            {blockTypes.map(([type, label]) => (
                                <button
                                    type="button"
                                    key={type}
                                    className="mk-secondary"
                                    disabled={content.blocks.length >= 50}
                                    onClick={() =>
                                        addBlocks([createBlock(type)])
                                    }
                                >
                                    <Plus size={14} /> {label}
                                </button>
                            ))}
                        </div>

                        <div className="mk-section-presets">
                            <strong>Insert section layouts</strong>

                            <div className="mk-block-palette">
                                {[
                                    ['property', 'Featured property'],
                                    ['construction', 'Project update'],
                                    ['article', 'Blog article'],
                                    ['announcement', 'Announcement'],
                                ].map(([type, label]) => (
                                    <button
                                        key={type}
                                        type="button"
                                        disabled={content.blocks.length > 47}
                                        onClick={() => insertSection(type)}
                                    >
                                        <Plus size={14} /> {label}
                                    </button>
                                ))}
                            </div>

                            <small>
                                These layouts are editable placeholders,
                                not live property or project imports.
                            </small>
                        </div>

                        {content.blocks.map((block, index) => (
                            <div
                                className="mk-content-block"
                                key={block.id}
                            >
                                <div className="mk-block-header">
                                    <strong>
                                        {index + 1}. {block.type}
                                    </strong>

                                    <div className="mk-actions">
                                        <button
                                            type="button"
                                            aria-label="Move block up"
                                            disabled={index === 0}
                                            onClick={() =>
                                                moveBlock(index, -1)
                                            }
                                        >
                                            <ArrowUp size={15} />
                                        </button>

                                        <button
                                            type="button"
                                            aria-label="Move block down"
                                            disabled={
                                                index ===
                                                content.blocks.length - 1
                                            }
                                            onClick={() =>
                                                moveBlock(index, 1)
                                            }
                                        >
                                            <ArrowDown size={15} />
                                        </button>

                                        <button
                                            type="button"
                                            aria-label="Remove content block"
                                            onClick={() =>
                                                removeBlock(block.id)
                                            }
                                        >
                                            <Trash2 size={15} />
                                        </button>
                                    </div>
                                </div>

                                {block.type !== 'divider' && (
                                    <label>
                                        {block.type === 'image'
                                            ? 'Image description'
                                            : 'Content'}

                                        <textarea
                                            rows={
                                                block.type === 'text' ? 5 : 2
                                            }
                                            maxLength={10000}
                                            value={block.text || ''}
                                            onChange={event => updateBlock(
                                                block.id,
                                                'text',
                                                event.target.value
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
                                            onChange={event => updateBlock(
                                                block.id,
                                                'url',
                                                event.target.value
                                            )}
                                        />
                                    </label>
                                )}
                            </div>
                        ))}

                        {!content.blocks.length && (
                            <div className="mk-empty">
                                Add a content block to start designing.
                            </div>
                        )}
                    </div>

                    {error && (
                        <p className="mk-error" role="alert">
                            {error}
                        </p>
                    )}

                    <div className="mk-studio-footer">
                        <button
                            type="submit"
                            className="mk-primary"
                            disabled={!enabled}
                        >
                            <Save size={17} />
                            Save {noun} draft
                        </button>

                        <button
                            type="button"
                            className="mk-secondary"
                            onClick={onClose}
                        >
                            Cancel
                        </button>

                        <small>
                            No email will be sent.
                        </small>
                    </div>
                </form>

                <aside className="mk-studio-preview">
                    <div className="mk-studio-section">
                        <div className="mk-section-heading">
                            <FileText size={20} />
                            <h3>Live design preview</h3>
                        </div>

                        <div className="mk-inbox-preview">
                            <strong>ECCOMIIMOS</strong>

                            <span>
                                {content.subject || 'Email subject'}
                            </span>

                            <small>
                                {previewText || 'Your email preview text'}
                            </small>
                        </div>
                    </div>

                    <MarketingEmailPreview template={content} />

                    <div className="mk-studio-section">
                        <h3>Delivery controls</h3>

                        <p className="mk-muted">
                            Save your draft before configuring a simulated
                            delivery schedule.
                        </p>

                        <div className="mk-actions">
                            <button type="button" disabled>
                                Send test email
                            </button>

                            <button type="button" disabled>
                                Send now
                            </button>
                        </div>

                        <small className="mk-muted">
                            Live delivery requires verified backend integration.
                        </small>
                    </div>
                </aside>
            </div>
        </section>
    );
}