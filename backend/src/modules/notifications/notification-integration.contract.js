import assert from 'node:assert/strict';

import {
    normalizeNotificationOwner,
    normalizeNotificationDatabaseId,
    normalizeNotificationTargetPath,
    assertNotificationType,
    assertPreferenceEnabled,
    assertNotificationPublicId,
    getNotificationOwnerColumn,
    normalizeNotificationLimit,
} from './notification.policy.js';

assert.equal(
    normalizeNotificationOwner({
        actorType: 'client',
        actorId: '123',
    }).actorId,
    '123',
);

assert.equal(
    getNotificationOwnerColumn('admin'),
    'administrator_id',
);

assert.equal(
    getNotificationOwnerColumn('client'),
    'client_id',
);

assert.throws(() => getNotificationOwnerColumn('public'));

assert.throws(() => normalizeNotificationOwner({
    actorType: 'anonymous',
    actorId: '1',
}));

assert.throws(() => normalizeNotificationDatabaseId('0'));
assert.throws(() => normalizeNotificationDatabaseId('-1'));
assert.throws(() => normalizeNotificationDatabaseId('18446744073709551616'));

assert.equal(assertNotificationType('payment'), 'payment');
assert.equal(assertNotificationType('document'), 'document');
assert.throws(() => assertNotificationType('unknown'));

assert.equal(assertPreferenceEnabled(false), false);
assert.throws(() => assertPreferenceEnabled('false'));

assert.equal(normalizeNotificationLimit(100), 100);
assert.throws(() => normalizeNotificationLimit(101));

assert.equal(
    normalizeNotificationTargetPath('/account/documents'),
    '/account/documents',
);

assert.throws(() => normalizeNotificationTargetPath('//external.example'));
assert.throws(() => normalizeNotificationTargetPath('/account/../admin'));

assert.throws(() => assertNotificationPublicId(
    '00000000-0000-0000-0000-000000000000',
));

console.log('OWNER_SCOPING_VERIFIED=true');
console.log('UNSIGNED_IDENTIFIER_BOUNDARIES_VERIFIED=true');
console.log('NOTIFICATION_TYPE_VALIDATION_VERIFIED=true');
console.log('STRICT_PREFERENCE_BOOLEAN_VERIFIED=true');
console.log('PAGINATION_LIMIT_VERIFIED=true');
console.log('SECURE_TARGET_PATH_VERIFIED=true');
console.log('OFFLINE_BACKEND_NOTIFICATION_POLICY_VERIFIED=true');