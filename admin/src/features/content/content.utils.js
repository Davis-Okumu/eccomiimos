import {
    contentModules,
    contentTransitions,
} from './content.constants.js';

export function createContentSlug(value) {
    return String(value || '')
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 180)
        .replace(/-+$/, '');
}

export function availableContentStatuses(type, existing) {
    const config = contentModules[type];

    if (!existing) return [config.statuses[0]];

    return [
        existing.status,
        ...(contentTransitions[existing.status] || []),
    ].filter(status => config.statuses.includes(status));
}

export function validContentLink(value) {
    if (!value) return true;

    if (/[\u0000-\u001f\u007f\\]/.test(value)) {
        return false;
    }

    if (value.startsWith('/') && !value.startsWith('//')) {
        return true;
    }

    try {
        const url = new URL(value);

        return (
            url.protocol === 'https:' &&
            !url.username &&
            !url.password
        );
    } catch {
        return false;
    }
}

export function validateContentRecord(
    type,
    record,
    records,
    media,
) {
    const config = contentModules[type];

    if (!config) return 'Unknown content module.';

    const existing = records[type].find(
        item => item.id === record.id,
    );

    if (
        !availableContentStatuses(type, existing)
            .includes(record.status)
    ) {
        return 'Invalid content status transition.';
    }

    for (const field of config.fields) {
        const value = record[field.name];

        if (
            field.required &&
            !String(value ?? '').trim()
        ) {
            return `${field.label} is required.`;
        }

        if (
            field.maxLength &&
            String(value ?? '').length > field.maxLength
        ) {
            return `${field.label} exceeds its maximum length.`;
        }

        if (
            field.options &&
            value &&
            !field.options.includes(value)
        ) {
            return `${field.label} is invalid.`;
        }

        if (field.type === 'number') {
            const number = Number(value);

            if (
                !Number.isInteger(number) ||
                number < field.min ||
                number > field.max
            ) {
                return `${field.label} is outside the supported range.`;
            }
        }
    }

    if (record.slug !== undefined) {
        if (
            !record.slug ||
            !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(record.slug)
        ) {
            return 'Enter a valid lowercase URL slug.';
        }

        if (
            records[type].some(item =>
                item.id !== record.id &&
                item.slug === record.slug,
            )
        ) {
            return 'This URL slug is already in use.';
        }
    }

    if (
        record.mediaId &&
        !media.some(item => item.id === record.mediaId)
    ) {
        return 'The selected media item no longer exists.';
    }

    if (type === 'articles') {
        const category = records.categories.find(
            item => item.id === record.categoryId,
        );

        if (!category) return 'Select an existing blog category.';

        if (
            record.status === 'published' &&
            category.status !== 'active'
        ) {
            return 'Published articles require an active category.';
        }
    }

    if (
        type === 'categories' &&
        record.status === 'inactive' &&
        records.articles.some(item =>
            item.categoryId === record.id &&
            item.status === 'published',
        )
    ) {
        return 'Unpublish linked articles before deactivating this category.';
    }

    if (type === 'homepage') {
        if (!validContentLink(record.buttonUrl)) {
            return 'Use a valid internal path or HTTPS destination.';
        }

        if (
            Boolean(record.buttonLabel) !==
            Boolean(record.buttonUrl)
        ) {
            return 'Provide both a button label and destination.';
        }

        if (
            record.sectionType === 'Hero' &&
            record.status === 'published' &&
            records.homepage.some(item =>
                item.id !== record.id &&
                item.sectionType === 'Hero' &&
                item.status === 'published',
            )
        ) {
            return 'Only one hero section may be published.';
        }
    }

    if (
        type === 'testimonials' &&
        record.status === 'published' &&
        record.consent !== true
    ) {
        return 'Publication consent must be recorded first.';
    }

    return '';
}

export function contentDate(value) {
    if (!value) return 'Not yet published';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return 'Unavailable';
    }

    return new Intl.DateTimeFormat('en-KE', {
        dateStyle: 'medium',
        timeZone: 'Africa/Nairobi',
    }).format(date);
}