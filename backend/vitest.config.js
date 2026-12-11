import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        environment: 'node',
        globals: false,

        include: [
            'tests/unit/**/*.test.js',
            'tests/integration/**/*.test.js',
        ],

        exclude: [
            'node_modules/**',
            'node_modules_recovery_*/**',
        ],

        testTimeout: 15000,
        hookTimeout: 15000,

        clearMocks: true,
        restoreMocks: true,
        unstubEnvs: true,
    },
});
