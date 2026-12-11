import { useState } from 'react';

import { appConfig } from '../../config/app.config.js';

import { ContentPreviewContext } from './ContentPreviewContext.js';
import { initialContentRecords } from './content-preview.data.js';
import { validateContentRecord } from './content.utils.js';

export default function ContentPreviewProvider({ children }) {
    const enabled =
        appConfig.isDevelopment &&
        appConfig.previewEnabled;

    const [records, setRecords] = useState(() =>
        enabled
            ? structuredClone(initialContentRecords)
            : Object.fromEntries(
                Object.keys(initialContentRecords)
                    .map(key => [key, []]),
            ),
    );

    function save(type, record, media = []) {
        if (!enabled || !Object.hasOwn(records, type)) {
            return 'Content preview is unavailable.';
        }

        const error = validateContentRecord(
            type, record, records, media,
        );

        if (error) return error;

        const previous = records[type].find(
            item => item.id === record.id,
        );

        const now = new Date().toISOString();

        const next = {
            ...record,
            createdAt: previous?.createdAt || now,
            updatedAt: now,
            publishedAt: record.status === 'published'
                ? previous?.status === 'published'
                    ? previous.publishedAt || now
                    : now
                : previous?.publishedAt || null,
        };

        setRecords(current => ({
            ...current,
            [type]: previous
                ? current[type].map(item =>
                    item.id === next.id ? next : item,
                )
                : [...current[type], next],
        }));

        return '';
    }

    function remove(type, id) {
        if (!enabled || !Object.hasOwn(records, type)) {
            return 'Content preview is unavailable.';
        }

        const record = records[type].find(
            item => item.id === id,
        );

        if (!record) return 'Record not found.';

        if (record.status === 'published') {
            return 'Unpublish this record before removing it.';
        }

        if (
            type === 'categories' &&
            records.articles.some(item =>
                item.categoryId === id,
            )
        ) {
            return 'This category is still referenced by articles.';
        }

        setRecords(current => ({
            ...current,
            [type]: current[type].filter(
                item => item.id !== id,
            ),
        }));

        return '';
    }

    function usesMedia(id) {
        return Object.values(records).some(items =>
            items.some(item => item.mediaId === id),
        );
    }

    return (
        <ContentPreviewContext.Provider value={{
            enabled,
            records,
            save,
            remove,
            usesMedia,
        }}>
            {children}
        </ContentPreviewContext.Provider>
    );
}