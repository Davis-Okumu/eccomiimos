import { Tags, MapPin, ListChecks } from 'lucide-react';

export const taxonomyConfig = {
    categories: {
        title: 'Property categories',
        singular: 'category',
        description: 'Organize listings into property categories.',
        icon: Tags,
        collection: 'categories',
        save: 'saveCategory',
        hasSlug: true,
        hasDescription: true,
    },

    locations: {
        title: 'Property locations',
        singular: 'location',
        description: 'Manage towns, neighbourhoods and property locations.',
        icon: MapPin,
        collection: 'locations',
        save: 'saveLocation',
        hasRegion: true,
        hasDescription: true,
    },

    amenities: {
        title: 'Property amenities',
        singular: 'amenity',
        description: 'Manage the features available on property listings.',
        icon: ListChecks,
        collection: 'amenities',
        save: 'saveAmenity',
    },
};
