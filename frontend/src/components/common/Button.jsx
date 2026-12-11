import { Link } from 'react-router-dom';
import { LoaderCircle } from 'lucide-react';

import { classNames } from '../../utils/classNames.js';

import './Button.css';

export default function Button({
    children,
    to,
    variant = 'primary',
    size = 'medium',
    icon: Icon,
    iconPosition = 'right',
    loading = false,
    disabled = false,
    fullWidth = false,
    className,
    type = 'button',
    ...props
}) {
    const classes = classNames(
        'button',
        `button--${variant}`,
        `button--${size}`,
        fullWidth && 'button--full',
        className,
    );

    const content = (
        <>
            {loading && (
                <LoaderCircle
                    className="button__spinner"
                    size={18}
                    aria-hidden="true"
                />
            )}

            {!loading &&
                Icon &&
                iconPosition === 'left' && (
                    <Icon
                        size={18}
                        aria-hidden="true"
                    />
                )}

            <span>{children}</span>

            {!loading &&
                Icon &&
                iconPosition === 'right' && (
                    <Icon
                        size={18}
                        aria-hidden="true"
                    />
                )}
        </>
    );

    if (to && !disabled && !loading) {
        return (
            <Link
                to={to}
                className={classes}
                {...props}
            >
                {content}
            </Link>
        );
    }

    return (
        <button
            type={type}
            className={classes}
            disabled={disabled || loading}
            aria-busy={loading || undefined}
            {...props}
        >
            {content}
        </button>
    );
}
