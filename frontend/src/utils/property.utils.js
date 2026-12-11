export function readPropertyFilters(params) {
    return {
        q: params.get('q') || '',
        type: params.get('type') || '',
        location: params.get('location') || '',
        minPrice: params.get('minPrice') || '',
        maxPrice: params.get('maxPrice') || '',
        bedrooms: params.get('bedrooms') || '',
        sort: params.get('sort') || 'featured',
        saved: params.get('saved') === '1',
    };
}

export function filterProperties(items, filters, savedIds = []) {
    const query = filters.q.trim().toLowerCase();

    const results = items.filter(property => {
        const searchable = [
            property.title,
            property.location,
            property.label,
            property.reference,
        ].join(' ').toLowerCase();

        if (query && !searchable.includes(query)) return false;

        if (
            filters.type &&
            property.type !== filters.type
        ) return false;

        if (
            filters.location &&
            !property.location.toLowerCase().includes(
                filters.location.toLowerCase(),
            )
        ) return false;

        if (
            filters.minPrice &&
            property.price < Number(filters.minPrice)
        ) return false;

        if (
            filters.maxPrice &&
            property.price > Number(filters.maxPrice)
        ) return false;

        if (
            filters.bedrooms &&
            (
                property.bedrooms == null ||
                property.bedrooms < Number(filters.bedrooms)
            )
        ) return false;

        if (
            filters.saved &&
            !savedIds.includes(property.id)
        ) return false;

        return true;
    });

    switch (filters.sort) {
        case 'price-asc':
            return results.sort((a, b) => a.price - b.price);

        case 'price-desc':
            return results.sort((a, b) => b.price - a.price);

        case 'area-desc':
            return results.sort(
                (a, b) => (b.area || 0) - (a.area || 0),
            );

        case 'name':
            return results.sort(
                (a, b) => a.title.localeCompare(b.title),
            );

        default:
            return results.sort(
                (a, b) => Number(b.featured) - Number(a.featured),
            );
    }
}

export function countPropertyFilters(filters) {
    return [
        filters.q,
        filters.type,
        filters.location,
        filters.minPrice,
        filters.maxPrice,
        filters.bedrooms,
        filters.saved,
    ].filter(Boolean).length;
}
