import {
    createInterfaceRouter,
} from './interface-router.js';

export function createPublicRouter(options = {}) {
    return createInterfaceRouter('public', options);
}
