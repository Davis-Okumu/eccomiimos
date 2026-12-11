import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

import './Management.css';

export default function ManagementDialog({
    title,
    description,
    onClose,
    children,
    wide = false,
}) {
    const ref = useRef(null);
    const titleId = useId();

    useEffect(() => {
        const dialog = ref.current;
        const previous = document.activeElement;

        if (!dialog.open) dialog.showModal();

        return () => {
            if (dialog.open) dialog.close();

            if (previous instanceof HTMLElement) {
                previous.focus();
            }
        };
    }, []);

    return (
        <dialog
            ref={ref}
            aria-labelledby={titleId}
            className={`management-dialog ${
                wide ? 'management-dialog--wide' : ''
            }`}
            onCancel={event => {
                event.preventDefault();
                onClose();
            }}
        >
            <div className="management-dialog__header">
                <div>
                    <h2 id={titleId}>{title}</h2>
                    {description && <p>{description}</p>}
                </div>

                <button
                    type="button"
                    aria-label="Close dialog"
                    onClick={onClose}
                >
                    <X size={22} />
                </button>
            </div>

            <div className="management-dialog__body">
                {children}
            </div>
        </dialog>
    );
}
