export function marketingId() {
    return globalThis.crypto.randomUUID();
}

export function safeMarketingUrl(value) {
    try {
        const url = new URL(value);

        return url.protocol === 'https:' &&
            !url.username &&
            !url.password
            ? url.href
            : '';
    } catch {
        return '';
    }
}

export function eligibleSubscribers(subscribers, suppressions, audience) {
    const blocked = new Set(
        suppressions
            .filter(item => item.active)
            .map(item => item.subscriberId)
    );

    return subscribers.filter(item => {
        if (
            item.status !== 'confirmed' ||
            item.consent !== true ||
            blocked.has(item.id)
        ) {
            return false;
        }

        if (audience === 'property_interest') {
            return item.interest === 'property';
        }

        if (audience === 'construction_interest') {
            return item.interest === 'construction';
        }

        return audience === 'confirmed_subscribers';
    });
}

export function validateTemplate(template) {
    if (!template.name?.trim()) {
        return 'Template name is required.';
    }

    if (!template.subject?.trim()) {
        return 'Email subject is required.';
    }

    if (template.name.length > 150 || template.subject.length > 200) {
        return 'Template name or subject is too long.';
    }

    if (!template.blocks?.length || template.blocks.length > 50) {
        return 'Include between 1 and 50 content blocks.';
    }

    for (const block of template.blocks) {
        if (!['heading', 'text', 'image', 'button', 'divider'].includes(block.type)) {
            return 'Unsupported content block.';
        }

        if (String(block.text || '').length > 10000) {
            return 'A content block is too long.';
        }

        if (['image', 'button'].includes(block.type)) {
            if (!safeMarketingUrl(block.url)) {
                return 'Image and button URLs must use HTTPS.';
            }

            if (!block.text?.trim()) {
                return 'Image descriptions and button labels are required.';
            }
        }

        if (
            ['heading', 'text'].includes(block.type) &&
            !block.text?.trim()
        ) {
            return 'Text blocks cannot be empty.';
        }
    }

    return '';
}

export function validateCampaign(campaign, templates) {
    if (!['campaign', 'newsletter'].includes(campaign.kind)) {
        return 'Select a valid communication type.';
    }
    if (!campaign.name?.trim()) {
        return 'Campaign name is required.';
    }

    if (campaign.name.length > 150) {
        return 'Campaign name is too long.';
    }

    if (!templates.some(item => item.id === campaign.templateId)) {
        return 'Select an existing email template.';
    }

    if (![
        'confirmed_subscribers',
        'property_interest',
        'construction_interest',
    ].includes(campaign.audience)) {
        return 'Select a supported preview audience.';
    }

    return '';
}

export function marketingDate(value) {
    if (!value) return 'Not scheduled';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return 'Invalid date';

    return new Intl.DateTimeFormat('en-KE', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Africa/Nairobi',
    }).format(date);
}

export function percentage(value, total) {
    return total > 0
        ? `${((value / total) * 100).toFixed(1)}%`
        : '0.0%';
}