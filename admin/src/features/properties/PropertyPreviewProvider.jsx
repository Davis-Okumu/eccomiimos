import { useContentPreview } from '../../hooks/useContentPreview.js';

import { useConstructionPreview } from '../../hooks/useConstructionPreview.js';

import { useEffect, useRef, useState } from 'react';

import { appConfig } from '../../config/app.config.js';

import {
    initialProperties,
    initialCategories,
    initialLocations,
    initialAmenities,
    initialMedia,
} from './property-preview.data.js';

import {
    PropertyPreviewContext,
} from './PropertyPreviewContext.js';

export default function PropertyPreviewProvider({ children }) {
    const enabled =
        appConfig.isDevelopment && appConfig.previewEnabled;

    const [properties, setProperties] = useState(
        () => enabled ? structuredClone(initialProperties) : [],
    );

    const [categories, setCategories] = useState(
        () => enabled ? structuredClone(initialCategories) : [],
    );

    const [locations, setLocations] = useState(
        () => enabled ? structuredClone(initialLocations) : [],
    );

    const [amenities, setAmenities] = useState(
        () => enabled ? structuredClone(initialAmenities) : [],
    );

    const [media, setMedia] = useState(
        () => enabled ? structuredClone(initialMedia) : [],
    );

    const construction = useConstructionPreview();

    const content = useContentPreview();
    const objectUrls = useRef(new Set());

    function constructionUsesMedia(id) {
        return [
            ...construction.records.services,
            ...construction.records.projects,
        ].some(item => item.mediaIds?.includes(id));
    }

    useEffect(() => {
        const urls = objectUrls.current;

        return () => {
            urls.forEach(url => URL.revokeObjectURL(url));
            urls.clear();
        };
    }, []);

    function update(setter, record) {
        if (!enabled) return;

        setter(current =>
            current.some(item => item.id === record.id)
                ? current.map(item =>
                    item.id === record.id ? record : item,
                )
                : [...current, record],
        );
    }

    function addMedia(record, file) {
        if (!enabled) return;

        const url = URL.createObjectURL(file);
        objectUrls.current.add(url);

        update(setMedia, {
            ...record,
            url,
            source: 'local-preview',
        });
    }

    function removeMedia(id) {
        if (content.usesMedia(id)) {
            return false;
        }

        if (!enabled) return false;

        if (
            properties.some(item => item.mediaIds.includes(id)) ||
            constructionUsesMedia(id)
        ) {
            return false;
        }

        const item = media.find(record => record.id === id);

        if (item?.source === 'local-preview') {
            URL.revokeObjectURL(item.url);
            objectUrls.current.delete(item.url);
        }

        setMedia(current =>
            current.filter(record => record.id !== id),
        );

        return true;
    }

    function resetPreview() {
        if (!enabled) return;

        objectUrls.current.forEach(
            url => URL.revokeObjectURL(url),
        );

        objectUrls.current.clear();

        construction.reset();
        setProperties(structuredClone(initialProperties));
        setCategories(structuredClone(initialCategories));
        setLocations(structuredClone(initialLocations));
        setAmenities(structuredClone(initialAmenities));
        setMedia(structuredClone(initialMedia));
    }

    return (
        <PropertyPreviewContext.Provider
            value={{
                enabled,
                properties,
                categories,
                locations,
                amenities,
                media,

                saveProperty: record => update(setProperties, record),
                saveCategory: record => update(setCategories, record),
                saveLocation: record => update(setLocations, record),
                saveAmenity: record => update(setAmenities, record),
                saveMedia: record => update(setMedia, record),

                addMedia,
                removeMedia,
                resetPreview,
            }}
        >
            {children}
        </PropertyPreviewContext.Provider>
    );
}
