import { Heart } from 'lucide-react';
import useSavedProperties from '../../hooks/useSavedProperties.js';

import './SavePropertyButton.css';

export default function SavePropertyButton({
    property,
    compact = false,
}) {
    const { isSaved, toggleSavedProperty } = useSavedProperties();
    const saved = isSaved(property.id);

    return (
        <button
            type="button"
            className={`save-property-button ${
                compact ? 'save-property-button--compact' : ''
            } ${saved ? 'is-saved' : ''}`}
            aria-pressed={saved}
            aria-label={`${saved ? 'Remove saved' : 'Save'} ${property.title}`}
            onClick={() => toggleSavedProperty(property.id)}
        >
            <Heart
                size={19}
                fill={saved ? 'currentColor' : 'none'}
            />

            {!compact && (
                <span>{saved ? 'Saved' : 'Save property'}</span>
            )}
        </button>
    );
}
