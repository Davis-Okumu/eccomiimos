import { useState } from 'react';

import { appConfig } from '../../config/app.config.js';
import { ConstructionPreviewContext } from './ConstructionPreviewContext.js';
import { initialConstructionRecords } from './construction-preview.data.js';

export default function ConstructionPreviewProvider({ children }) {
    const enabled =
        appConfig.isDevelopment && appConfig.previewEnabled;

    const [records, setRecords] = useState(() =>
        enabled
            ? structuredClone(initialConstructionRecords)
            : {
                services: [],
                categories: [],
                projects: [],
                milestones: [],
                requests: [],
            },
    );

    function save(type, record) {
        if (!enabled || !Object.hasOwn(records, type)) return;

        setRecords(current => ({
            ...current,
            [type]: current[type].some(item => item.id === record.id)
                ? current[type].map(item =>
                    item.id === record.id ? record : item,
                )
                : [...current[type], record],
        }));
    }

    function remove(type, id) {
        if (!enabled || !Object.hasOwn(records, type)) return false;

        if (
            type === 'categories' &&
            [...records.services, ...records.projects]
                .some(item => item.categoryId === id)
        ) return false;

        if (
            type === 'projects' &&
            records.milestones.some(item => item.projectId === id)
        ) return false;

        setRecords(current => ({
            ...current,
            [type]: current[type].filter(item => item.id !== id),
        }));

        return true;
    }

    function reset() {
        if (enabled) {
            setRecords(structuredClone(initialConstructionRecords));
        }
    }

    return (
        <ConstructionPreviewContext.Provider
            value={{ enabled, records, save, remove, reset }}
        >
            {children}
        </ConstructionPreviewContext.Provider>
    );
}