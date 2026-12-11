import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import dotenv from 'dotenv';

import {
    environmentSchema,
} from '../src/config/env.schema.js';

import {
    createOnlinePaymentConfig,
} from '../src/modules/payments/online-payment.config.js';

import {
    createPaymentProviderRegistry,
} from '../src/modules/payments/payment-provider.registry.js';

const backendRoot = fileURLToPath(
    new URL('../', import.meta.url)
);

const paymentSettingPattern =
    /^(?:PAYMENTS?|MPESA|CARD_PAYMENTS?|PAYSTACK|REFUNDS?|REFUND_EXECUTION)_/;

const requiredSettings = [
    'PAYMENTS_ENABLED',
    'PAYMENTS_MODE',
    'PAYMENTS_TIMEOUT_MS',

    'MPESA_ENABLED',
    'MPESA_PAYMENT_PROVIDER',
    'MPESA_ENVIRONMENT',
    'MPESA_CONSUMER_KEY',
    'MPESA_CONSUMER_SECRET',
    'MPESA_SHORTCODE',
    'MPESA_PASSKEY',
    'MPESA_CALLBACK_URL',
    'MPESA_TRANSACTION_TYPE',
    'MPESA_PAYMENT_MIN_MINOR',
    'MPESA_PAYMENT_MAX_MINOR',

    'CARD_PAYMENTS_ENABLED',
    'CARD_PAYMENT_PROVIDER',
    'CARD_PAYMENT_MIN_MINOR',
    'CARD_PAYMENT_MAX_MINOR',

    'PAYSTACK_SECRET_KEY',
    'PAYSTACK_CALLBACK_URL',
    'PAYSTACK_WEBHOOK_SIGNING_SECRET',
    'PAYSTACK_WEBHOOK_PREVIOUS_SIGNING_SECRET',
];

const schemaShape = environmentSchema.shape;

if (!schemaShape || typeof schemaShape !== 'object') {
    throw new Error('Environment schema is unavailable.');
}

const settings = Object.keys(schemaShape)
    .filter(name => paymentSettingPattern.test(name))
    .sort();

for (const name of requiredSettings) {
    if (!Object.hasOwn(schemaShape, name)) {
        throw new Error(
            `Expected payment configuration field is missing: ${name}`
        );
    }
}

function sanitizedDefault(name) {
    // Never copy credentials from .env or process.env.
    if (
        /SECRET|PASSWORD|PASSKEY|TOKEN|KEY|SHORTCODE|MERCHANT|ACCOUNT|URL/i
            .test(name)
    ) {
        return '';
    }

    // All execution switches are disabled in generated templates.
    if (name.endsWith('_ENABLED')) {
        return 'false';
    }

    if (
        name === 'PAYMENTS_MODE' ||
        name === 'MPESA_ENVIRONMENT'
    ) {
        return 'sandbox';
    }

    const result = schemaShape[name].safeParse(undefined);

    if (!result.success) {
        return '';
    }

    if (
        typeof result.data === 'number' &&
        Number.isFinite(result.data)
    ) {
        return String(result.data);
    }

    if (
        typeof result.data === 'boolean'
    ) {
        return String(result.data);
    }

    if (
        [
            'MPESA_PAYMENT_PROVIDER',
            'CARD_PAYMENT_PROVIDER',
            'MPESA_TRANSACTION_TYPE',
        ].includes(name) &&
        typeof result.data === 'string' &&
        /^[A-Za-z0-9_-]+$/.test(result.data)
    ) {
        return result.data;
    }

    return '';
}

export function createPaymentEnvironmentTemplate() {
    const groups = [
        {
            title: 'GLOBAL PAYMENT CONFIGURATION',
            match: name => /^PAYMENTS?_/.test(name),
        },
        {
            title: 'M-PESA CONFIGURATION',
            match: name => /^MPESA_/.test(name),
        },
        {
            title: 'CARD PAYMENT CONFIGURATION',
            match: name => /^CARD_PAYMENTS?_/.test(name),
        },
        {
            title: 'PAYSTACK AND WEBHOOK CONFIGURATION',
            match: name => /^PAYSTACK_/.test(name),
        },
        {
            title: 'REFUND CONFIGURATION',
            match: name => /^REFUND/.test(name),
        },
    ];

    const lines = [
        '# ECCOMIIMOS PAYMENT ENVIRONMENT REFERENCE',
        '# Generated from the central application environment schema.',
        '# This template contains no merchant credentials.',
        '# Payment execution is intentionally disabled.',
        '# Amount limits use integer minor units.',
        '# KES 1.00 equals 100 minor units.',
        '',
    ];

    for (const group of groups) {
        const keys = settings.filter(group.match);

        if (!keys.length) {
            continue;
        }

        lines.push(
            '# ========================================',
            `# ${group.title}`,
            '# ========================================',
        );

        for (const name of keys) {
            lines.push(`${name}=${sanitizedDefault(name)}`);
        }

        lines.push('');
    }

    return lines.join('\n');
}

function readAssignments(source) {
    const counts = new Map();

    const pattern =
        /^[ \t]*(?:export[ \t]+)?([A-Z][A-Z0-9_]*)[ \t]*=/gm;

    for (const match of source.matchAll(pattern)) {
        const name = match[1];

        if (!paymentSettingPattern.test(name)) {
            continue;
        }

        counts.set(name, (counts.get(name) ?? 0) + 1);
    }

    return counts;
}

function denyNetwork() {
    throw new Error('Network access is forbidden in configuration inspection.');
}

function safeRegistry(env) {
    return createPaymentProviderRegistry(env, {
        fetchImpl: denyNetwork,
    });
}

export function inspectPaymentEnvironment(source, inherited = {}) {
    const parsed = dotenv.parse(source);

    // Match the application's existing dotenv override:false policy.
    const effective = {
        ...parsed,
        ...inherited,
    };

    const assignments = readAssignments(source);

    const duplicates = [...assignments.entries()]
        .filter(([, count]) => count > 1)
        .map(([name]) => name);

    const unknown = [...assignments.keys()]
        .filter(name => !settings.includes(name));

    const schemaResult =
        environmentSchema.safeParse(effective);

    const paymentIssues = new Set();

    let unrelatedIssueCount = 0;

    if (!schemaResult.success) {
        for (const issue of schemaResult.error.issues) {
            const field = issue.path[0];

            if (
                typeof field === 'string' &&
                settings.includes(field)
            ) {
                paymentIssues.add(field);
            } else {
                unrelatedIssueCount++;
            }
        }
    }

    let configurationValid = false;

    let summary = {
        enabled: false,
        mode: 'unknown',
        methods: [],
    };

    try {
        const configuration =
            createOnlinePaymentConfig(effective);

        const registry = safeRegistry(effective);

        summary = {
            enabled: configuration.enabled === true,

            mode: ['sandbox', 'production'].includes(configuration.mode)
                ? configuration.mode
                : 'unknown',

            methods: registry.listMethods().map(method => ({
                code: ['mpesa', 'card'].includes(method.code)
                    ? method.code
                    : 'unknown',

                provider: ['mpesa', 'paystack'].includes(method.provider)
                    ? method.provider
                    : 'unknown',

                configured: method.configured === true,

                // Readiness is deliberately kept separate from configuration.
                available: false,
            })),
        };

        configurationValid =
            paymentIssues.size === 0 &&
            duplicates.length === 0 &&
            unknown.length === 0;
    } catch {
        // Never print provider errors or raw environment values.
        configurationValid = false;
    }

    const inventory = settings.map(name => ({
        name,

        state:
            typeof effective[name] === 'string' &&
            effective[name].trim() !== ''
                ? 'PRESENT'
                : Object.hasOwn(effective, name)
                    ? 'EMPTY'
                    : 'DEFAULT_OR_MISSING',

        inheritedOverride:
            Object.hasOwn(inherited, name) &&
            inherited[name] !== parsed[name],
    }));

    return {
        configurationValid,
        applicationSchemaValid: schemaResult.success,
        unrelatedIssueCount,

        duplicateSettings: duplicates,
        unknownSettings: unknown,
        paymentIssues: [...paymentIssues],

        summary,
        inventory,

        financialExecutionAvailable: false,
    };
}

function configurationReport() {
    const source = readFileSync(
        path.join(backendRoot, '.env'),
        'utf8'
    );

    const result = inspectPaymentEnvironment(
        source,
        process.env
    );

    console.log('PAYMENT CONFIGURATION INVENTORY');

    for (const item of result.inventory) {
        console.log(
            `${item.name}: ${item.state}` +
            (item.inheritedOverride
                ? ' (process environment override present)'
                : '')
        );
    }

    console.log(
        `PAYMENT_CONFIGURATION_VALID=${result.configurationValid}`
    );

    console.log(
        `APPLICATION_ENVIRONMENT_VALID=${result.applicationSchemaValid}`
    );

    console.log(
        `NONPAYMENT_ENVIRONMENT_ISSUES=${result.unrelatedIssueCount}`
    );

    console.log(
        `PAYMENTS_CONFIGURED_ENABLED=${result.summary.enabled}`
    );

    console.log(
        `PAYMENT_MODE=${result.summary.mode}`
    );

    for (const name of result.duplicateSettings) {
        console.log(`DUPLICATE_SETTING=${name}`);
    }

    for (const name of result.unknownSettings) {
        console.log(`UNREGISTERED_SETTING=${name}`);
    }

    for (const name of result.paymentIssues) {
        console.log(`INVALID_SETTING=${name}`);
    }

    for (const method of result.summary.methods) {
        console.log(
            `METHOD=${method.code};` +
            `PROVIDER=${method.provider};` +
            `CONFIGURED=${method.configured};` +
            'AVAILABLE=false'
        );
    }

    console.log('MERCHANT_CREDENTIAL_VALUES_EXPOSED=false');
    console.log('PROVIDER_REQUESTS_EXECUTED=false');
    console.log('FINANCIAL_EXECUTION_AVAILABLE=false');
}

function offlineTests() {
    const template = createPaymentEnvironmentTemplate();

    const defaults = dotenv.parse(template);

    for (const name of requiredSettings) {
        assert.ok(
            Object.hasOwn(defaults, name),
            `Missing template setting: ${name}`
        );
    }

    assert.equal(defaults.PAYMENTS_ENABLED, 'false');
    assert.equal(defaults.MPESA_ENABLED, 'false');
    assert.equal(defaults.CARD_PAYMENTS_ENABLED, 'false');
    assert.equal(defaults.PAYMENTS_MODE, 'sandbox');

    assert.equal(defaults.PAYSTACK_SECRET_KEY, '');
    assert.equal(defaults.MPESA_CONSUMER_KEY, '');
    assert.equal(defaults.MPESA_CONSUMER_SECRET, '');
    assert.equal(defaults.MPESA_PASSKEY, '');

    const disabled = createOnlinePaymentConfig({
        PAYMENTS_ENABLED: 'false',
        PAYMENTS_MODE: 'sandbox',
    });

    assert.equal(disabled.enabled, false);

    // Synthetic configuration fixtures: not merchant credentials.
    const sandbox = {
        PAYMENTS_ENABLED: 'true',
        PAYMENTS_MODE: 'sandbox',
        PAYMENTS_TIMEOUT_MS: '30000',

        MPESA_ENABLED: 'true',
        MPESA_PAYMENT_PROVIDER: 'paystack',
        MPESA_ENVIRONMENT: 'sandbox',
        MPESA_PAYMENT_MIN_MINOR: '100',
        MPESA_PAYMENT_MAX_MINOR: '15000000',

        CARD_PAYMENTS_ENABLED: 'true',
        CARD_PAYMENT_PROVIDER: 'paystack',
        CARD_PAYMENT_MIN_MINOR: '100',
        CARD_PAYMENT_MAX_MINOR: '15000000',

        PAYSTACK_SECRET_KEY:
            'sk_test_offline_fixture_not_a_real_credential',

        PAYSTACK_CALLBACK_URL:
            'https://example.invalid/payment-return',
    };

    const registry = safeRegistry(sandbox);

    const methods = registry.listMethods();

    assert.equal(methods.length, 2);

    assert.equal(
        methods.find(method => method.code === 'mpesa')?.provider,
        'paystack'
    );

    assert.equal(
        methods.find(method => method.code === 'card')?.provider,
        'paystack'
    );

    assert.ok(
        methods.every(method => method.available === false)
    );

    const cardOnly = safeRegistry({
        ...sandbox,
        MPESA_ENABLED: 'false',
    }).listMethods();

    assert.equal(cardOnly.length, 1);
    assert.equal(cardOnly[0].code, 'card');

    const mobileOnly = safeRegistry({
        ...sandbox,
        CARD_PAYMENTS_ENABLED: 'false',
    }).listMethods();

    assert.equal(mobileOnly.length, 1);
    assert.equal(mobileOnly[0].code, 'mpesa');

    assert.throws(() => createOnlinePaymentConfig({
        ...sandbox,
        PAYSTACK_SECRET_KEY: '',
    }));

    assert.throws(() => createOnlinePaymentConfig({
        ...sandbox,
        PAYSTACK_SECRET_KEY:
            'sk_live_offline_fixture_not_a_real_credential',
    }));

    assert.throws(() => createOnlinePaymentConfig({
        ...sandbox,
        PAYSTACK_CALLBACK_URL:
            'http://example.invalid/payment-return',
    }));

    assert.throws(() => createOnlinePaymentConfig({
        ...sandbox,
        MPESA_PAYMENT_MIN_MINOR: '101',
    }));

    assert.throws(() => createOnlinePaymentConfig({
        ...sandbox,
        MPESA_PAYMENT_MIN_MINOR: '10000',
        MPESA_PAYMENT_MAX_MINOR: '100',
    }));

    // Discover the direct M-Pesa provider code from the actual schema.
    const providerField = schemaShape.MPESA_PAYMENT_PROVIDER;

    const directProvider = [
        'daraja',
        'mpesa',
        'safaricom',
    ].find(value => providerField.safeParse(value).success);

    assert.ok(
        directProvider,
        'Direct M-Pesa provider setting not found.'
    );

    const direct = safeRegistry({
        ...sandbox,

        MPESA_PAYMENT_PROVIDER: directProvider,

        MPESA_CONSUMER_KEY: 'offline-fixture-key',
        MPESA_CONSUMER_SECRET: 'offline-fixture-secret',
        MPESA_SHORTCODE: '123456',
        MPESA_PASSKEY: 'offline-fixture-passkey',

        MPESA_CALLBACK_URL:
            'https://example.invalid/mpesa-callback',

        MPESA_TRANSACTION_TYPE:
            'CustomerPayBillOnline',

        CARD_PAYMENTS_ENABLED: 'false',
        PAYSTACK_SECRET_KEY: '',
        PAYSTACK_CALLBACK_URL: '',
    }).listMethods();

    assert.equal(direct.length, 1);
    assert.equal(direct[0].code, 'mpesa');
    assert.equal(direct[0].provider, 'mpesa');
    assert.equal(direct[0].available, false);

    const duplicateSource =
        'PAYMENTS_ENABLED=false\n' +
        'PAYMENTS_ENABLED=true\n';

    assert.equal(
        readAssignments(duplicateSource).get('PAYMENTS_ENABLED'),
        2
    );

    assert.equal(
        settings.includes('PAYSTACK_SECRET_KEY'),
        true
    );

    console.log('AUTHORITATIVE_ENV_SCHEMA_VERIFIED=true');
    console.log('SECRET_FREE_TEMPLATE_VERIFIED=true');
    console.log('DISABLED_DEFAULT_VERIFIED=true');
    console.log('DYNAMIC_PAYSTACK_MPESA_SELECTION_VERIFIED=true');
    console.log('DIRECT_DARAJA_SELECTION_VERIFIED=true');
    console.log('CARD_ONLY_CONFIGURATION_VERIFIED=true');
    console.log('MPESA_ONLY_CONFIGURATION_VERIFIED=true');
    console.log('MISSING_CREDENTIALS_REJECTED=true');
    console.log('MIXED_PROVIDER_ENVIRONMENT_REJECTED=true');
    console.log('INSECURE_CALLBACK_REJECTED=true');
    console.log('INVALID_MPESA_LIMITS_REJECTED=true');
    console.log('DUPLICATE_SETTINGS_DETECTION_VERIFIED=true');
    console.log('CONFIGURATION_DOES_NOT_ENABLE_EXECUTION=true');
    console.log('OFFLINE_CONFIGURATION_CONTRACTS_VERIFIED=true');
}

const command = process.argv[2] ?? '--report';

try {
    if (command === '--template') {
        process.stdout.write(
            createPaymentEnvironmentTemplate()
        );
    } else if (command === '--self-test') {
        offlineTests();
    } else if (command === '--report') {
        configurationReport();
    } else {
        throw new Error('Unsupported configuration inspection command.');
    }
} catch {
    // Prevent errors from accidentally exposing configured credentials.
    console.error(
        'Payment configuration inspection failed. ' +
        'Review the environment schema and offline contracts.'
    );

    process.exitCode = 1;
}