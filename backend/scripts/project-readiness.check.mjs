import {
    existsSync,
    readFileSync,
    readdirSync,
    statSync,
} from 'node:fs';

import {
    dirname,
    join,
    relative,
    resolve,
} from 'node:path';

import {
    fileURLToPath,
} from 'node:url';

import assert from 'node:assert/strict';

const ROOT = resolve(
    dirname(fileURLToPath(import.meta.url)),
    '..',
    '..',
);

function read(relativePath) {
    return readFileSync(
        join(ROOT, relativePath),
        'utf8',
    ).replace(/^\uFEFF/, '');
}

function section(title) {
    console.log('\n' + '='.repeat(80));
    console.log(title);
    console.log('='.repeat(80));
}

function walk(directory) {
    const absolute = join(ROOT, directory);

    if (!existsSync(absolute)) {
        return [];
    }

    const result = [];

    for (const entry of readdirSync(absolute, {
        withFileTypes: true,
    })) {
        if (entry.isSymbolicLink()) {
            continue;
        }

        if (
            [
                'node_modules',
                'dist',
                'backups',
                'storage',
                '.git',
                'coverage',
            ].includes(entry.name)
        ) {
            continue;
        }

        const path = join(directory, entry.name);

        if (entry.isDirectory()) {
            result.push(...walk(path));
        } else if (entry.isFile()) {
            result.push(path);
        }
    }

    return result.sort();
}

function safePath(path) {
    return path.replaceAll('\\', '/');
}

/*
 * Read environment setting names only.
 *
 * Never output values, credentials, tokens,
 * provider keys or connection strings.
 */
function environmentKeys(source) {
    const keys = new Map();

    for (const line of source.split(/\r?\n/)) {
        const match = line.match(
            /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/,
        );

        if (!match) {
            continue;
        }

        const key = match[1];

        keys.set(
            key,
            (keys.get(key) ?? 0) + 1,
        );
    }

    return keys;
}

function checkEnvironmentKeys(application, references = []) {
    const actual = environmentKeys(
        read(`${application}/.env`),
    );

    const duplicates = [...actual]
        .filter(([, count]) => count > 1)
        .map(([key]) => key)
        .sort();

    const expected = new Set();

    for (const reference of references) {
        if (!existsSync(join(ROOT, reference))) {
            continue;
        }

        for (const key of environmentKeys(read(reference)).keys()) {
            expected.add(key);
        }
    }

    const missing = [...expected]
        .filter(key => !actual.has(key))
        .sort();

    console.log(`Application: ${application}`);
    console.log(`Defined setting names: ${actual.size}`);
    console.log(`Referenced setting names: ${expected.size}`);
    console.log(`Duplicate setting names: ${duplicates.length}`);
    console.log(`Missing reference settings: ${missing.length}`);

    for (const key of duplicates) {
        console.log(`[DUPLICATE] ${key}`);
    }

    for (const key of missing) {
        console.log(`[CONFIGURATION REQUIRED] ${key}`);
    }

    return {
        duplicateCount: duplicates.length,
        missingCount: missing.length,
    };
}

function checkMigrationManifest() {
    const manifest = JSON.parse(
        read('backend/database/migration.manifest.json'),
    );

    assert.ok(Array.isArray(manifest.migrations));

    const inventory = readdirSync(
        join(ROOT, 'backend/database/migrations'),
    )
        .filter(filename => filename.endsWith('.sql'))
        .sort();

    const registered = manifest.migrations.map(
        entry => entry.filename,
    );

    assert.equal(
        new Set(registered).size,
        registered.length,
        'Duplicate migration filename.',
    );

    assert.deepEqual(
        [...registered].sort(),
        inventory,
        'Migration manifest differs from SQL inventory.',
    );

    for (const [index, entry] of manifest.migrations.entries()) {
        assert.equal(entry.version, index + 1);

        assert.match(
            entry.filename,
            new RegExp(
                `^${String(entry.version).padStart(3, '0')}_`,
            ),
        );
    }

    console.log(
        `Registered SQL migrations: ${registered.length}`,
    );

    console.log('MIGRATION_MANIFEST_MATCH=true');

    return registered.length;
}

function inspectApplication(application) {
    const packageJson = JSON.parse(
        read(`${application}/package.json`),
    );

    const source = walk(`${application}/src`);

    const javascript = source.filter(
        path => /\.(?:js|jsx|mjs|cjs)$/.test(path),
    );

    const stylesheets = source.filter(
        path => path.endsWith('.css'),
    );

    const contracts = javascript.filter(
        path => /\.(?:contract|test|spec)\.(?:js|mjs)$/.test(path),
    );

    console.log(`Application: ${application}`);
    console.log(`Package: ${packageJson.name}`);
    console.log(`JavaScript source files: ${javascript.length}`);
    console.log(`Stylesheets: ${stylesheets.length}`);
    console.log(`Source contracts: ${contracts.length}`);
    console.log(`Package lock present: ${
        existsSync(join(ROOT, application, 'package-lock.json'))
    }`);

    return javascript;
}

function inspectLiteralFlag(relativePath, flag) {
    const source = read(relativePath);

    const pattern = new RegExp(
        `\\b${flag}\\s*(?::|=)\\s*(true|false)\\b`,
        'g',
    );

    const values = [
        ...new Set(
            [...source.matchAll(pattern)].map(
                match => match[1],
            ),
        ),
    ];

    if (values.length !== 1) {
        return 'REVIEW_REQUIRED';
    }

    return values[0] === 'true'
        ? 'STATIC_TRUE'
        : 'STATIC_FALSE';
}

function inspectRegistrationFiles() {
    const registrations = walk('backend/src/routes')
        .filter(
            path => path.endsWith('.registration.js'),
        );

    for (const path of registrations) {
        const source = read(path);

        const imports = [
            ...source.matchAll(
                /from\s+['"]([^'"]+)['"]/g,
            ),
        ];

        console.log(safePath(path));

        for (const match of imports) {
            const specifier = match[1];

            if (!specifier.startsWith('.')) {
                continue;
            }

            const target = resolve(
                dirname(join(ROOT, path)),
                specifier,
            );

            if (!existsSync(target)) {
                console.log(
                    `  [MISSING IMPORT] ${
                        safePath(relative(ROOT, target))
                    }`,
                );
            }
        }
    }

    console.log(`Registration files examined: ${registrations.length}`);
}

function inspectAuthenticationInventory() {
    const targets = [
        'backend/src/modules/auth',
        'backend/src/middleware',
        'frontend/src/features/auth',
        'frontend/src/pages/auth',
        'frontend/src/context',
        'admin/src/features/auth',
        'admin/src/pages/auth',
        'admin/src/context',
    ];

    for (const directory of targets) {
        console.log(`\n${directory}`);

        const files = walk(directory).filter(
            path => /\.(?:js|jsx|mjs)$/.test(path),
        );

        if (!files.length) {
            console.log('  No matching source files.');
        }

        for (const path of files) {
            console.log(`  ${safePath(path)}`);
        }
    }
}

function inspectResourcePages() {
    for (const application of ['frontend', 'admin']) {
        const pages = walk(`${application}/src/pages`)
            .filter(path => path.endsWith('.jsx'));

        console.log(`\n${application}: ${pages.length} pages`);

        for (const path of pages) {
            const source = read(path);

            const marker =
                /live\s+(?:customer\s+)?data\s+is\s+not\s+connected/i.test(source) ||
                /authentication\s+is\s+not\s+connected/i.test(source) ||
                /development\s+preview/i.test(source);

            if (marker) {
                console.log(
                    `[PREVIEW MARKER] ${safePath(path)}`,
                );
            }
        }
    }
}

function run() {
    section('APPLICATION INVENTORY');

    for (const application of [
        'backend',
        'frontend',
        'admin',
    ]) {
        inspectApplication(application);
    }

    section('MIGRATION REGISTRY');

    const migrationCount = checkMigrationManifest();

    section('SECRET-FREE CONFIGURATION INVENTORY');

    const backendEnvironment = checkEnvironmentKeys(
        'backend',
        [
            'backend/.env.example',
            'backend/.env.payments.example',
            'backend/.env.communications.example',
            'backend/.env.communication-runtime.example',
        ],
    );

    const frontendEnvironment = checkEnvironmentKeys(
        'frontend',
        ['frontend/.env.example'],
    );

    const adminEnvironment = checkEnvironmentKeys(
        'admin',
        ['admin/.env.example'],
    );

    section('CUSTOMER APPLICATION ACTIVATION STATUS');

    const frontendFlags = [
        'livePublicReads',
        'livePublicSubmissions',
        'liveAuthentication',
        'liveCustomerResources',
        'livePayments',
        'liveDocumentDownloads',
    ];

    for (const flag of frontendFlags) {
        console.log(
            `${flag}: ${
                inspectLiteralFlag(
                    'frontend/src/config/integration.config.js',
                    flag,
                )
            }`,
        );
    }

    section('ADMINISTRATOR ACTIVATION STATUS');

    console.log(
        'isAuthenticated: ' +
        inspectLiteralFlag(
            'admin/src/context/AuthProvider.jsx',
            'isAuthenticated',
        ),
    );

    section('COMMUNICATION ACTIVATION STATUS');

    console.log(
        'externalDeliveryEnabled: ' +
        inspectLiteralFlag(
            'backend/src/communications/communications-runtime.policy.js',
            'externalDeliveryEnabled',
        ),
    );

    section('BACKEND MODULE REGISTRATION INVENTORY');

    inspectRegistrationFiles();

    section('AUTHENTICATION SOURCE INVENTORY');

    inspectAuthenticationInventory();

    section('CUSTOMER AND ADMINISTRATOR PREVIEW INVENTORY');

    inspectResourcePages();

    section('READINESS SUMMARY');

    console.log(`Migration count: ${migrationCount}`);

    console.log(
        'Duplicate environment settings: ' +
        (
            backendEnvironment.duplicateCount +
            frontendEnvironment.duplicateCount +
            adminEnvironment.duplicateCount
        ),
    );

    console.log(
        'Missing reference settings: ' +
        (
            backendEnvironment.missingCount +
            frontendEnvironment.missingCount +
            adminEnvironment.missingCount
        ),
    );

    console.log('STATIC_READINESS_INVENTORY_COMPLETED=true');
    console.log('DATABASE_RUNTIME_VERIFIED=false');
    console.log('LIVE_AUTHENTICATION_VERIFIED=false');
    console.log('LIVE_PAYMENT_VERIFIED=false');
    console.log('LIVE_COMMUNICATION_VERIFIED=false');
    console.log('PRODUCTION_RELEASE_AUTHORIZED=false');
}

try {
    run();
} catch {
    /*
     * Do not expose raw errors that might contain
     * configuration file content.
     */
    console.error('PROJECT_READINESS_CHECK_FAILED=true');

    process.exitCode = 1;
}