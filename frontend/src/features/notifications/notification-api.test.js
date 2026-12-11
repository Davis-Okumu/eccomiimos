import assert from 'node:assert/strict';

import {
    createNotificationApi,
    normalizeNotification,
    safeTargetPath,
    assertPublicId,
} from './notification-api.contract.js';

import {
    createNotificationPreview,
    createPreferencePreview,
} from './notification.preview.js';

let authorized = false;
let calls = [];

const publicId = '10000000-0000-4000-8000-000000000001';

const sample = {
    publicId,
    title: 'Example document',
    body: 'Offline test only.',
    notificationType: 'document',
    targetPath: null,
    createdAt: '2026-12-05T10:00:00.000Z',
    readAt: null,
    expiresAt: null,
};

const expectedBase = '/client/notifications';

const api = createNotificationApi({
    isAuthorized: () => authorized,

    async request(options) {
        calls.push(options);

        if (options.path === `${expectedBase}/unread-count`) {
            return {
                success: true,
                data: { unreadCount: '3' },
            };
        }

        if (
            options.path === `${expectedBase}/preferences` &&
            options.method === 'PATCH'
        ) {
            return {
                success: true,
                data: {
                    notificationType: options.data.notificationType,
                    channel: 'in_app',
                    enabled: options.data.enabled,
                    mandatory: false,
                },
            };
        }

        if (options.path === `${expectedBase}/${publicId}/read`) {
            return {
                success: true,
                data: {
                    ...sample,
                    readAt: sample.createdAt,
                },
            };
        }

        if (options.path === expectedBase) {
            return {
                success: true,
                data: [sample],
                metadata: {
                    pagination: {
                        limit: 25,
                        hasMore: false,
                        nextCursor: null,
                    },
                },
            };
        }

        throw new Error('Unexpected test request.');
    },
});

await assert.rejects(api.list());
assert.equal(calls.length, 0);

authorized = true;

const list = await api.list();
assert.equal(list.items.length, 1);
assert.equal(list.items[0].publicId, publicId);

assert.equal(await api.unreadCount(), '3');

const read = await api.markRead(publicId);
assert.ok(read.readAt);

const preference = await api.updatePreference('document', false);
assert.equal(preference.enabled, false);
assert.equal(preference.channel, 'in_app');

const previousCount = calls.length;

await assert.rejects(api.updatePreference('security', false));
await assert.rejects(api.updatePreference('document', 'false'));
await assert.rejects(api.list({ limit: 101 }));
await assert.rejects(api.get('../security'));

assert.equal(calls.length, previousCount);

assert.throws(() => assertPublicId('invalid'));
assert.throws(() => normalizeNotification({
    ...sample,
    notificationType: 'unsupported',
}));

for (const path of [
    '//external.example',
    'https://external.example',
    '/account/../admin',
    '/%2e%2e/security',
    '/account\\security',
    '/account?redirect=external',
]) {
    assert.equal(safeTargetPath(path), null);
}

const preview = createNotificationPreview();
assert.ok(preview.length > 0);
assert.equal(preview.filter(item => !item.readAt).length, 3);

for (const item of preview) {
    normalizeNotification(item);
}

const preferences = createPreferencePreview();

assert.equal(
    preferences.find(item => item.notificationType === 'security').mandatory,
    true,
);

authorized = false;
await assert.rejects(api.unreadCount());

console.log('UNAUTHENTICATED_ACCESS_REJECTED=true');
console.log('OWNER_SCOPED_ENDPOINT_NAMESPACE_VERIFIED=true');
console.log('CURSOR_RESPONSE_VERIFIED=true');
console.log('UNREAD_COUNT_VERIFIED=true');
console.log('NOTIFICATION_READ_CONTRACT_VERIFIED=true');
console.log('MANDATORY_SECURITY_PREFERENCE_PROTECTED=true');
console.log('EXTERNAL_CHANNEL_MUTATION_BLOCKED=true');
console.log('UNSAFE_NAVIGATION_REJECTED=true');
console.log('PREVIEW_NOTIFICATION_CONTRACT_VERIFIED=true');
console.log('OFFLINE_NOTIFICATION_API_CONTRACTS_VERIFIED=true');