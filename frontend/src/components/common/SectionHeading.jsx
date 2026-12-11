import { classNames } from '../../utils/classNames.js';

export default function SectionHeading({
    eyebrow,
    title,
    description,
    centered = false,
    className,
    children,
}) {
    return (
        <div
            className={classNames(
                'section-heading',
                centered && 'section-heading--center',
                className,
            )}
        >
            {eyebrow && (
                <span className="eyebrow">
                    {eyebrow}
                </span>
            )}

            <h2>{title}</h2>

            {description && <p>{description}</p>}

            {children}
        </div>
    );
}
