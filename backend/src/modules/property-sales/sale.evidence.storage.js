import path from 'node:path';

import {
    constants,
} from 'node:fs';

import {
    lstat,
    realpath,
    open,
} from 'node:fs/promises';

import {
    createHash,
    timingSafeEqual,
} from 'node:crypto';

import {
    AuthorizationError,
} from '../../errors/index.js';

import {
    normalizePublicId,
} from './commercial.policy.js';

import {
    normalizeEvidenceDigest,
} from './sale.evidence.policy.js';

import {
    AUTHORITATIVE_EVIDENCE_LIMITS,
} from './sale.evidence.authority.js';

function requireCondition(condition) {
    if (!condition) {
        throw new AuthorizationError();
    }
}

function assertContained(root, candidate) {
    const relative = path.relative(root, candidate);

    requireCondition(
        relative !== '' &&
        relative !== '..' &&
        !relative.startsWith(`..${path.sep}`) &&
        !path.isAbsolute(relative),
    );
}

function normalizeStorageKey(value) {
    requireCondition(
        typeof value === 'string' &&
        value.length > 0 &&
        value.length <= 1024,
    );

    requireCondition(
        !value.includes('\\') &&
        !value.includes(':') &&
        !value.includes('\0') &&
        !value.startsWith('/'),
    );

    const segments = value.split('/');

    for (const segment of segments) {
        requireCondition(
            /^[A-Za-z0-9][A-Za-z0-9._-]{0,254}$/
                .test(segment) &&
            segment !== '.' &&
            segment !== '..' &&
            !segment.endsWith('.') &&
            !/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i
                .test(segment),
        );
    }

    return segments;
}

async function inspectPath(root, segments) {
    let current = root;

    for (let index = 0; index < segments.length; index++) {
        current = path.join(
            current,
            segments[index],
        );

        assertContained(root, current);

        const info = await lstat(current);

        requireCondition(!info.isSymbolicLink());

        if (index < segments.length - 1) {
            requireCondition(info.isDirectory());
        } else {
            requireCondition(info.isFile());
        }

        const resolved = await realpath(current);

        assertContained(root, resolved);

        requireCondition(
            path.relative(current, resolved) === '',
        );
    }

    return current;
}

function assertFileIdentity(before, after) {
    requireCondition(
        before.dev === after.dev &&
        before.ino === after.ino &&
        before.size === after.size &&
        before.mtimeNs === after.mtimeNs &&
        before.ctimeNs === after.ctimeNs,
    );
}

/*
 * This reader supports an explicitly configured
 * local private-storage provider.
 *
 * The storage directory must be controlled exclusively
 * by the application and trusted operating-system users.
 */
export function createPrivateEvidenceStorageReader({
    privateRoot,
    provider,
} = {}) {
    if (
        typeof privateRoot !== 'string' ||
        !path.isAbsolute(privateRoot) ||
        typeof provider !== 'string' ||
        !/^[a-z][a-z0-9_-]{0,49}$/.test(provider)
    ) {
        throw new TypeError(
            'Explicit private storage configuration required.',
        );
    }

    const configuredRoot = path.resolve(privateRoot);

    return async function readPrivateMedia(input) {
        requireCondition(
            input?.provider === provider,
        );

        normalizePublicId(input.mediaId);

        const segments =
            normalizeStorageKey(input.storageKey);

        const digest =
            normalizeEvidenceDigest(
                input.expectedDigest,
            );

        const maximum = input.maximumBytes;
        const expected = input.expectedSize;

        requireCondition(
            Number.isSafeInteger(maximum) &&
            maximum > 0 &&
            maximum <=
                AUTHORITATIVE_EVIDENCE_LIMITS
                    .maximumDocumentBytes &&
            Number.isSafeInteger(expected) &&
            expected > 0 &&
            expected <= maximum,
        );

        let handle;
        let bytes;

        try {
            const rootInfo =
                await lstat(configuredRoot);

            requireCondition(
                rootInfo.isDirectory() &&
                !rootInfo.isSymbolicLink(),
            );

            const root =
                await realpath(configuredRoot);

            requireCondition(
                path.relative(configuredRoot, root) === '',
            );

            const candidate =
                await inspectPath(root, segments);

            const before =
                await lstat(candidate, {
                    bigint: true,
                });

            requireCondition(
                before.isFile() &&
                !before.isSymbolicLink() &&
                before.nlink === 1n &&
                before.size === BigInt(expected),
            );

            const flags =
                constants.O_RDONLY |
                (constants.O_NOFOLLOW ?? 0);

            handle = await open(candidate, flags);

            const opened =
                await handle.stat({
                    bigint: true,
                });

            requireCondition(
                opened.isFile() &&
                opened.nlink === 1n,
            );

            assertFileIdentity(before, opened);

            bytes = Buffer.alloc(expected);

            let offset = 0;

            while (offset < expected) {
                const result = await handle.read(
                    bytes,
                    offset,
                    expected - offset,
                    offset,
                );

                requireCondition(
                    result.bytesRead > 0,
                );

                offset += result.bytesRead;
            }

            const extra = Buffer.alloc(1);

            const trailing = await handle.read(
                extra,
                0,
                1,
                expected,
            );

            extra.fill(0);

            requireCondition(
                trailing.bytesRead === 0,
            );

            const after =
                await handle.stat({
                    bigint: true,
                });

            assertFileIdentity(opened, after);

            const finalPath =
                await inspectPath(root, segments);

            requireCondition(
                finalPath === candidate,
            );

            const finalInfo =
                await lstat(finalPath, {
                    bigint: true,
                });

            assertFileIdentity(after, finalInfo);

            const actual = createHash('sha256')
                .update(bytes)
                .digest();

            requireCondition(
                timingSafeEqual(
                    actual,
                    Buffer.from(digest, 'hex'),
                ),
            );

            await handle.close();
            handle = undefined;

            return bytes;
        } catch {
            if (bytes) {
                bytes.fill(0);
            }

            throw new AuthorizationError();
        } finally {
            if (handle) {
                await handle.close().catch(() => {});
            }
        }
    };
}

export const EVIDENCE_STORAGE_CAPABILITIES =
    Object.freeze({
        explicitPrivateRoot: true,
        explicitProviderBinding: true,
        boundedReads: true,
        pathContainment: true,
        symbolicLinkChecks: true,
        hardLinkRejection: true,
        fileIdentityChecks: true,
        sha256Verification: true,
        remoteFetching: false,
        arbitraryProviderSelection: false,
        trustedStorageDirectoryRequired: true,
        activationReady: false,
    });
