import { useState } from 'react';
import { appConfig } from '../../config/app.config.js';
import { MarketingPreviewContext } from './MarketingPreviewContext.js';
import { initialMarketingData } from './marketing-preview.data.js';
import {
    marketingId,
    validateTemplate,
    validateCampaign,
    eligibleSubscribers,
} from './marketing.utils.js';

const emptyData = {
    templates: [],
    campaigns: [],
    subscribers: [],
    suppressions: [],
    notifications: [],
    deliveries: [],
};

export default function MarketingPreviewProvider({ children }) {
    const enabled =
        appConfig.isDevelopment === true &&
        appConfig.previewEnabled === true;

    const [data, setData] = useState(() =>
        structuredClone(enabled ? initialMarketingData : emptyData)
    );

    function saveTemplate(template) {
        if (!enabled) return 'Marketing preview is disabled.';

        const error = validateTemplate(template);

        if (error) return error;

        const existing = data.templates.find(item => item.id === template.id);

        if (
            existing &&
            data.campaigns.some(item =>
                item.templateId === existing.id &&
                item.status !== 'draft'
            )
        ) {
            return 'Duplicate this template before editing it.';
        }

        const record = {
            ...structuredClone(template),
            id: template.id || marketingId(),
        };

        setData(previous => ({
            ...previous,
            templates: [
                ...previous.templates.filter(item => item.id !== record.id),
                record,
            ],
        }));

        return '';
    }

    function saveCampaign(campaign) {
        if (!enabled) return 'Marketing preview is disabled.';

        const error = validateCampaign(campaign, data.templates);

        if (error) return error;

        const existing = data.campaigns.find(item => item.id === campaign.id);

        if (existing && existing.status !== 'draft') {
            return 'Only draft campaigns can be edited.';
        }

        const record = {
            ...campaign,
            id: campaign.id || marketingId(),
            status: 'draft',
            scheduledAt: '',
        };

        setData(previous => ({
            ...previous,
            campaigns: [
                ...previous.campaigns.filter(item => item.id !== record.id),
                record,
            ],
        }));

        return '';
    }

    function saveComposedCampaign(campaign, template) {
        if (!enabled) {
            return 'Marketing preview is disabled.';
        }

        const existing = data.campaigns.find(
            item => item.id === campaign.id
        );

        if (existing && existing.status !== 'draft') {
            return 'Only drafts can be edited.';
        }

        if (existing && existing.kind !== campaign.kind) {
            return 'The communication type cannot be changed.';
        }

        const templateError = validateTemplate(template);

        if (templateError) return templateError;

        // Every composed draft owns a separate content snapshot.
        // Shared templates and completed communications are preserved.
        const templateRecord = {
            ...structuredClone(template),
            id: marketingId(),
        };

        const campaignRecord = {
            ...campaign,
            id: campaign.id || marketingId(),
            templateId: templateRecord.id,
            status: 'draft',
            scheduledAt: '',
        };

        const campaignError = validateCampaign(
            campaignRecord,
            [...data.templates, templateRecord]
        );

        if (campaignError) return campaignError;

        setData(previous => ({
            ...previous,
            templates: [
                ...previous.templates,
                templateRecord,
            ],
            campaigns: [
                ...previous.campaigns.filter(
                    item => item.id !== campaignRecord.id
                ),
                campaignRecord,
            ],
        }));

        return '';
    }

    function deleteDraft(id) {
        if (!enabled) {
            return 'Marketing preview is disabled.';
        }

        const record = data.campaigns.find(
            item => item.id === id
        );

        if (!record || record.status !== 'draft') {
            return 'Only draft communications can be deleted.';
        }

        if (data.deliveries.some(item => item.campaignId === id)) {
            return 'A communication with delivery history cannot be deleted.';
        }

        setData(previous => ({
            ...previous,
            campaigns: previous.campaigns.filter(
                item => item.id !== id
            ),
        }));

        return '';
    }

    function duplicateCampaign(id) {
        const source = data.campaigns.find(item => item.id === id);

        if (!source) return 'Campaign not found.';

        return saveCampaign({
            ...source,
            id: marketingId(),
            name: `${source.name.slice(0, 140)} - copy`,
        });
    }

    function scheduleCampaign(id, scheduledAt) {
        if (!enabled) return 'Marketing preview is disabled.';

        const campaign = data.campaigns.find(item => item.id === id);

        if (!campaign || campaign.status !== 'draft') {
            return 'Only draft campaigns can be scheduled.';
        }

        if (
            !scheduledAt ||
            !Number.isFinite(Date.parse(scheduledAt)) ||
            Date.parse(scheduledAt) <= Date.now()
        ) {
            return 'Choose a valid future date.';
        }

        const recipients = eligibleSubscribers(
            data.subscribers,
            data.suppressions,
            campaign.audience
        );

        if (!recipients.length) {
            return 'No eligible preview subscribers.';
        }

        setData(previous => ({
            ...previous,
            campaigns: previous.campaigns.map(item =>
                item.id === id
                    ? { ...item, status: 'scheduled', scheduledAt }
                    : item
            ),
        }));

        return '';
    }

    function cancelCampaign(id) {
        if (!enabled) return 'Marketing preview is disabled.';

        const campaign = data.campaigns.find(item => item.id === id);

        if (!campaign || !['draft', 'scheduled'].includes(campaign.status)) {
            return 'This campaign cannot be cancelled.';
        }

        setData(previous => ({
            ...previous,
            campaigns: previous.campaigns.map(item =>
                item.id === id
                    ? { ...item, status: 'cancelled' }
                    : item
            ),
        }));

        return '';
    }

    function markNotification(id) {
        if (!enabled) return;

        setData(previous => ({
            ...previous,
            notifications: previous.notifications.map(item =>
                item.id === id ? { ...item, read: true } : item
            ),
        }));
    }

    function dismissNotification(id) {
        if (!enabled) return;

        setData(previous => ({
            ...previous,
            notifications: previous.notifications.filter(item => item.id !== id),
        }));
    }

    function reset() {
        if (enabled) {
            setData(structuredClone(initialMarketingData));
        }
    }

    return (
        <MarketingPreviewContext.Provider value={{
            enabled,
            data,
            saveTemplate,
            saveCampaign,
            saveComposedCampaign,
            deleteDraft,
            duplicateCampaign,
            scheduleCampaign,
            cancelCampaign,
            markNotification,
            dismissNotification,
            reset,
        }}>
            {children}
        </MarketingPreviewContext.Provider>
    );
}