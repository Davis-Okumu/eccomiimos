import {
    cpSync,
    existsSync,
    lstatSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from 'node:fs';

import path from 'node:path';

import {
    fileURLToPath,
    pathToFileURL,
} from 'node:url';

import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const backend = fileURLToPath(
    new URL('../', import.meta.url)
);

const project = path.resolve(backend, '..');

let sandbox = null;
let passed = 0;
let failed = 0;

const contracts = [
    [
        'src/modules/payments/online-payment-mpesa.contract.js',
        'OFFLINE_MPESA_PROVIDER_CONTRACTS_VERIFIED=true',
    ],
    [
        'src/modules/payments/online-payment-recovery.contract.js',
        'OFFLINE_PAYMENT_RECOVERY_CONTRACTS_VERIFIED=true',
    ],
    [
        'src/modules/payments/online-payment-webhook.contract.js',
        'OFFLINE_WEBHOOK_CONTRACTS_VERIFIED=true',
    ],
    [
        'src/modules/payments/online-payment-inbox.contract.js',
        'OFFLINE_INBOX_CONTRACTS_VERIFIED=true',
    ],
    [
        'src/modules/payments/online-payment-operations.contract.js',
        'OFFLINE_PAYMENT_OPERATIONS_VERIFIED=true',
    ],
    [
        'src/modules/payments/online-payment-integration.contract.js',
        'OFFLINE_PAYMENT_INTEGRATION_VERIFIED=true',
    ],
    [
        'src/modules/payments/online-payment-runtime.contract.js',
        'OFFLINE_PAYMENT_RUNTIME_CONTRACTS_VERIFIED=true',
    ],
    [
        'src/modules/payments/online-payment-refund.contract.js',
        'OFFLINE_REFUND_CONTRACTS_VERIFIED=true',
    ],
    [
        'src/modules/payments/online-payment-refund-execution.contract.js',
        'OFFLINE_REFUND_EXECUTION_CONTRACTS_VERIFIED=true',
    ],
    [
        'database/payment-provider-migration.contract.js',
        'OFFLINE_MIGRATION_POLICY_VERIFIED=true',
    ],
    [
        'scripts/payment-config.check.js',
        'OFFLINE_CONFIGURATION_CONTRACTS_VERIFIED=true',
        ['--self-test'],
    ],
    [
        'scripts/payment-acceptance.contract.mjs',
        'CONSOLIDATED_PAYMENT_ACCEPTANCE_CONTRACT_VERIFIED=true',
    ],
];

function copySourceTree(source, destination) {
    cpSync(source, destination, {
        recursive: true,
        force: false,
        errorOnExist: true,

        filter(current) {
            const info = lstatSync(current);

            if (info.isSymbolicLink()) {
                throw new Error(
                    'Symbolic links are not permitted in test source copies.'
                );
            }

            const name = path.basename(current);

            if (
                name === 'node_modules' ||
                name === 'backups' ||
                name.startsWith('.env')
            ) {
                return false;
            }

            if (info.isDirectory()) {
                return true;
            }

            return info.isFile() &&
                /\.(?:js|mjs|cjs|json|sql|jsx|css|html)$/i.test(name);
        },
    });
}

function isolatedEnvironment() {
    const env = {};

    // Retain only basic operating-system environment variables.
    // Do not inherit application or merchant credentials.
    const allowed = new Set([
        'PATH',
        'SYSTEMROOT',
        'SYSTEMDRIVE',
        'WINDIR',
        'TEMP',
        'TMP',
        'HOME',
        'USERPROFILE',
        'LOCALAPPDATA',
        'APPDATA',
        'COMSPEC',
        'PATHEXT',
    ]);

    for (const [name, value] of Object.entries(process.env)) {
        if (allowed.has(name.toUpperCase())) {
            env[name] = value;
        }
    }

    return {
        ...env,

        NODE_ENV: 'test',

        // Ephemeral, synthetic application security values.
        APP_SECRET: randomBytes(64).toString('hex'),
        DATA_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
        SESSION_TOKEN_PEPPER: randomBytes(32).toString('hex'),
        CSRF_SECRET: randomBytes(32).toString('hex'),
        AUTH_CODE_PEPPER: randomBytes(32).toString('hex'),
        PASSWORD_RESET_PEPPER: randomBytes(32).toString('hex'),

        PAYMENTS_ENABLED: 'false',
        MPESA_ENABLED: 'false',
        CARD_PAYMENTS_ENABLED: 'false',
        PAYMENTS_MODE: 'sandbox',
        MPESA_ENVIRONMENT: 'sandbox',

        DB_NAME: 'offline_payment_acceptance',
        DB_USER: 'offline_fixture',
        DB_PASSWORD: '',
        DB_SSL_ENABLED: 'false',

        EMAIL_ENABLED: 'false',
        SMS_ENABLED: 'false',
        NO_COLOR: '1',
    };
}

function prepareSandbox() {
    sandbox = mkdtempSync(
        path.join(backend, '.payment-acceptance-')
    );

    // Existing dependencies are resolved from the parent backend.
    // No dependency installation is performed.

    copySourceTree(
        path.join(backend, 'src'),
        path.join(sandbox, 'src')
    );

    copySourceTree(
        path.join(backend, 'database'),
        path.join(sandbox, 'database')
    );

    writeFileSync(
        path.join(sandbox, 'package.json'),
        JSON.stringify({
            private: true,
            type: 'module',
        })
    );

    const scriptDirectory =
        path.join(sandbox, 'scripts');

    mkdirSync(scriptDirectory);

    for (const name of [
        'payment-config.check.js',
        'payment-acceptance.guard.mjs',
        'payment-acceptance.contract.mjs',
    ]) {
        cpSync(
            path.join(backend, 'scripts', name),
            path.join(scriptDirectory, name)
        );
    }

    for (const application of ['frontend', 'admin']) {
        const target = path.join(sandbox, application);

        mkdirSync(
            path.join(target, 'src', 'features'),
            { recursive: true }
        );

        writeFileSync(
            path.join(target, 'package.json'),
            '{"private":true,"type":"module"}'
        );

        copySourceTree(
            path.join(
                project,
                application,
                'src',
                'features',
                'payments'
            ),
            path.join(
                target,
                'src',
                'features',
                'payments'
            )
        );
    }

    if (existsSync(path.join(sandbox, '.env'))) {
        throw new Error(
            'Unexpected real environment file in sandbox.'
        );
    }

    console.log('ISOLATED_SOURCE_COPY_CREATED=true');
    console.log('REAL_ENVIRONMENT_FILE_COPIED=false');
    console.log('REAL_MERCHANT_CREDENTIALS_INHERITED=false');
}

function executeContract(relative, expected, args = []) {
    const target = path.join(sandbox, relative);

    if (!existsSync(target)) {
        throw new Error(
            'Reviewed contract missing: ' + relative
        );
    }

    const guard = pathToFileURL(
        path.join(
            sandbox,
            'scripts',
            'payment-acceptance.guard.mjs'
        )
    ).href;

    console.log('');
    console.log('RUNNING: ' + relative);

    const result = spawnSync(
        process.execPath,
        [
            '--import',
            guard,
            target,
            ...args,
        ],
        {
            cwd: sandbox,
            env: isolatedEnvironment(),
            encoding: 'utf8',
            timeout: 60000,
            maxBuffer: 8 * 1024 * 1024,
            windowsHide: true,
        }
    );

    if (result.stdout) {
        process.stdout.write(result.stdout);
    }

    if (result.stderr) {
        process.stderr.write(result.stderr);
    }

    if (
        result.error ||
        result.status !== 0 ||
        !result.stdout?.includes(expected) ||
        !result.stdout?.includes(
            'OFFLINE_NETWORK_GUARD_ACTIVE=true'
        )
    ) {
        failed++;

        console.log('[FAIL] ' + relative);

        return;
    }

    passed++;

    console.log('[PASS] ' + relative);
}

try {
    const runtime = readFileSync(
        path.join(
            backend,
            'src/modules/payments/online-payment.runtime.js'
        ),
        'utf8'
    );

    if (
        !/const\s+activationAuthorized\s*=\s*false/.test(runtime)
    ) {
        throw new Error(
            'Payment runtime activation safeguard missing.'
        );
    }

    prepareSandbox();

    for (const contract of contracts) {
        executeContract(...contract);
    }

} catch (error) {
    failed++;

    console.error(
        'Acceptance runner failed: ' + error.message
    );

} finally {
    if (sandbox) {
        try {
            // Only remove the newly created test directory.
            const expectedPrefix =
                path.join(backend, '.payment-acceptance-');

            if (!sandbox.startsWith(expectedPrefix)) {
                throw new Error('Invalid test cleanup destination.');
            }

            rmSync(sandbox, {
                recursive: true,
                force: true,
                maxRetries: 5,
                retryDelay: 300,
            });

            console.log('ISOLATED_TEST_FILES_REMOVED=true');

        } catch {
            failed++;

            console.error('TEST_WORKSPACE_CLEANUP_FAILED=true');
        }
    }
}

console.log('');
console.log('========================================');
console.log('PAYMENT ACCEPTANCE SUMMARY');
console.log('========================================');

console.log('Contracts passed: ' + passed);
console.log('Contracts failed: ' + failed);
console.log('Expected contracts: ' + contracts.length);

console.log('REAL_PROVIDER_OPERATIONS_NOT_TESTED=true');
console.log('DATABASE_INTEGRATION_NOT_TESTED=true');
console.log('LIVE_PAYMENT_ACTIVATION=false');

const success =
    failed === 0 &&
    passed === contracts.length;

console.log(
    'PAYMENT_ACCEPTANCE_SUITE_PASSED=' + success
);

process.exitCode = success ? 0 : 1;