import { useState } from 'react';

import {
    Link2,
    Unlink2,
} from 'lucide-react';

import {
    RELATIONSHIP_EXAMPLES,
} from '../../features/documents/document-relationship.preview.js';

import './DocumentRelationshipsPanel.css';

export default function DocumentRelationshipsPanel({
    document,
    onOperation,
}) {
    const [type, setType] = useState('property');
    const [target, setTarget] = useState(
        RELATIONSHIP_EXAMPLES.property[0],
    );

    const relationships =
        document.relationships ?? [];

    const locked =
        document.status !== 'active' ||
        document.evidenceProtected;

    return (
        <section className="drp-panel">
            <header>
                <Link2 size={22} />

                <div>
                    <h3>Related business records</h3>

                    <p>
                        Illustrative property, project,
                        contract and invoice associations.
                    </p>
                </div>
            </header>

            <div className="drp-notice">
                Linking a document does not grant
                customer access or change its contents.
                These are fictional preview records.
            </div>

            {relationships.length > 0 ? (
                <ul className="drp-list">
                    {relationships.map(item => (
                        <li key={`${item.type}:${item.target}`}>
                            <div>
                                <strong>{item.target}</strong>
                                <small>{item.type}</small>
                            </div>

                            <button
                                type="button"
                                disabled={locked}
                                onClick={() => onOperation(
                                    'unlink',
                                    {
                                        type: item.type,
                                        target: item.target,
                                    },
                                )}
                            >
                                <Unlink2 size={16} />
                                Unlink
                            </button>
                        </li>
                    ))}
                </ul>
            ) : (
                <p>No illustrative relationships.</p>
            )}

            {locked ? (
                <p className="drp-notice">
                    Archived or protected evidence
                    documents cannot be relinked here.
                </p>
            ) : (
                <form
                    onSubmit={event => {
                        event.preventDefault();

                        onOperation('link', {
                            type,
                            target,
                        });
                    }}
                >
                    <label>
                        Resource type

                        <select
                            value={type}
                            onChange={event => {
                                const value =
                                    event.target.value;

                                setType(value);

                                setTarget(
                                    RELATIONSHIP_EXAMPLES[
                                        value
                                    ][0],
                                );
                            }}
                        >
                            {Object.keys(
                                RELATIONSHIP_EXAMPLES,
                            ).map(key => (
                                <option key={key} value={key}>
                                    {key[0].toUpperCase() +
                                        key.slice(1)}
                                </option>
                            ))}
                        </select>
                    </label>

                    <label>
                        Illustrative resource

                        <select
                            value={target}
                            onChange={event =>
                                setTarget(event.target.value)
                            }
                        >
                            {RELATIONSHIP_EXAMPLES[type].map(
                                item => (
                                    <option key={item}>
                                        {item}
                                    </option>
                                ),
                            )}
                        </select>
                    </label>

                    <button
                        className="adm-docs-primary"
                        type="submit"
                    >
                        <Link2 size={17} />
                        Link sample document
                    </button>
                </form>
            )}
        </section>
    );
}
