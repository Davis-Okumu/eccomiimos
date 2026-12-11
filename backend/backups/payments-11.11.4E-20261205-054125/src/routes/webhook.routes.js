import {
    createInterfaceRouter,
} from './interface-router.js';

export function createWebhookRouter(options = {}) {
    return createInterfaceRouter('webhooks', options);
}
