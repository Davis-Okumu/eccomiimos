import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

import { appConfig } from '../../config/app.config.js';

const descriptions = {
    '/':
        'Explore real estate and construction services with ECCOMIIMOS.',

    '/properties':
        'Discover residential properties, commercial spaces and land opportunities.',

    '/construction':
        'Explore construction services and discuss your project requirements.',

    '/projects':
        'Explore construction and property development project portfolios.',

    '/about':
        'Learn about ECCOMIIMOS and its approach to real estate and construction.',

    '/blog':
        'Explore property, construction and development insights.',

    '/contact':
        'Contact ECCOMIIMOS for property enquiries and construction consultations.',

    '/faqs':
        'Find answers to frequently asked property and construction questions.',
};

const privatePaths = [
    '/account',
    '/login',
    '/register',
    '/forgot-password',
    '/reset-password',
];

function setMeta(attribute, key, content) {
    let element = document.head.querySelector(
        `meta[${attribute}="${key}"]`,
    );

    if (!element) {
        element = document.createElement('meta');
        element.setAttribute(attribute, key);
        document.head.appendChild(element);
    }

    element.setAttribute('content', content);
}

function setCanonical(url) {
    let element = document.head.querySelector(
        'link[rel="canonical"]',
    );

    if (!url) {
        element?.remove();
        return;
    }

    if (!element) {
        element = document.createElement('link');
        element.setAttribute('rel', 'canonical');
        document.head.appendChild(element);
    }

    element.setAttribute('href', url);
}

export default function SiteMetadata() {
    const { pathname } = useLocation();

    useEffect(() => {
        const description =
            descriptions[pathname] ||
            'Real estate and construction information from ECCOMIIMOS.';

        const privatePage = privatePaths.some(
            path =>
                pathname === path ||
                pathname.startsWith(`${path}/`),
        );

        setMeta('name', 'description', description);
        setMeta('property', 'og:description', description);

        // Indexing remains disabled until production content,
        // public routes and the final domain are approved.
        setMeta('name', 'robots', 'noindex, nofollow');

        if (privatePage || appConfig.isDevelopment) {
            setCanonical(null);
            return;
        }

        try {
            const site = new URL(appConfig.siteUrl);

            if (
                site.protocol !== 'https:' ||
                site.hostname === 'localhost' ||
                site.hostname === '127.0.0.1'
            ) {
                setCanonical(null);
                return;
            }

            const canonical = new URL(
                pathname,
                site.origin,
            );

            if (canonical.origin !== site.origin) {
                setCanonical(null);
                return;
            }

            setCanonical(canonical.href);
        } catch {
            setCanonical(null);
        }
    }, [pathname]);

    return null;
}
