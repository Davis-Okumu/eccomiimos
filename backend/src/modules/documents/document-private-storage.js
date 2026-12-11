import path from 'node:path';

import {
    constants,
} from 'node:fs';

import {
    mkdir,
    lstat,
    realpath,
    open,
    unlink,
} from 'node:fs/promises';

import {
    DOCUMENT_MAX_BYTES,
    assertDocumentStorageKey,
    normalizeDocumentSize,
} from './document-lifecycle.policy.js';

function assertDirectory(info) {
    if (
        !info.isDirectory() ||
        info.isSymbolicLink()
    ) {
        throw new Error(
            'Invalid private document directory.',
        );
    }
}

function assertRegularFile(info) {
    if (
        !info.isFile() ||
        info.isSymbolicLink() ||
        info.nlink !== 1n
    ) {
        throw new Error(
            'Invalid private document object.',
        );
    }
}

function assertSameFile(before, after) {
    if (
        before.dev !== after.dev ||
        before.ino !== after.ino ||
        before.size !== after.size ||
        before.mtimeNs !== after.mtimeNs ||
        before.ctimeNs !== after.ctimeNs
    ) {
        throw new Error(
            'Document object changed during access.',
        );
    }
}

export function createPrivateDocumentStorage({
    privateRoot,
    provider = 'local',
    maximumBytes = DOCUMENT_MAX_BYTES,
} = {}) {
    if (
        provider !== 'local' ||
        typeof privateRoot !== 'string' ||
        !path.isAbsolute(privateRoot)
    ) {
        throw new TypeError(
            'Configured local private storage is required.',
        );
    }

    normalizeDocumentSize(
        maximumBytes,
        DOCUMENT_MAX_BYTES,
    );

    const root = path.resolve(
        privateRoot,
        'documents',
    );

    async function inspectRoot(create = false) {
        if (create) {
            await mkdir(root, {
                recursive: true,
                mode: 0o700,
            });
        }

        assertDirectory(
            await lstat(privateRoot),
        );

        assertDirectory(
            await lstat(root),
        );

        const actual = await realpath(root);

        if (path.relative(root, actual) !== '') {
            throw new Error(
                'Private document directory is redirected.',
            );
        }

        return root;
    }

    function resolveKey(storageKey) {
        assertDocumentStorageKey(storageKey);

        const candidate = path.join(
            root,
            storageKey,
        );

        if (path.dirname(candidate) !== root) {
            throw new Error(
                'Document storage boundary violation.',
            );
        }

        return candidate;
    }

    async function write(storageKey, buffer) {
        if (!Buffer.isBuffer(buffer)) {
            throw new TypeError(
                'Document buffer required.',
            );
        }

        normalizeDocumentSize(
            buffer.length,
            maximumBytes,
        );

        const candidate = resolveKey(storageKey);

        await inspectRoot(true);

        let handle;
        let created = false;

        try {
            handle = await open(
                candidate,
                'wx',
                0o600,
            );

            created = true;

            await handle.writeFile(buffer);
            await handle.sync();
            await handle.close();

            handle = undefined;
        } catch (error) {
            if (handle) {
                await handle.close()
                    .catch(() => {});
            }

            if (created) {
                await unlink(candidate)
                    .catch(() => {});
            }

            throw error;
        }
    }

    async function read(storageKey, expectedSize) {
        const size = normalizeDocumentSize(
            expectedSize,
            maximumBytes,
        );

        const candidate = resolveKey(storageKey);

        await inspectRoot();

        let handle;
        let buffer;

        try {
            const before = await lstat(candidate, {
                bigint: true,
            });

            assertRegularFile(before);

            if (before.size !== BigInt(size)) {
                throw new Error(
                    'Document storage size mismatch.',
                );
            }

            const actual = await realpath(candidate);

            if (
                path.relative(candidate, actual) !== ''
            ) {
                throw new Error(
                    'Document storage path is redirected.',
                );
            }

            handle = await open(
                candidate,
                constants.O_RDONLY |
                    (constants.O_NOFOLLOW ?? 0),
            );

            const opened = await handle.stat({
                bigint: true,
            });

            assertRegularFile(opened);
            assertSameFile(before, opened);

            buffer = Buffer.alloc(size);

            let offset = 0;

            while (offset < size) {
                const result = await handle.read(
                    buffer,
                    offset,
                    size - offset,
                    offset,
                );

                if (result.bytesRead < 1) {
                    throw new Error(
                        'Incomplete document read.',
                    );
                }

                offset += result.bytesRead;
            }

            const extra = Buffer.alloc(1);

            const trailing = await handle.read(
                extra,
                0,
                1,
                size,
            );

            if (trailing.bytesRead !== 0) {
                throw new Error(
                    'Unexpected document content.',
                );
            }

            const after = await handle.stat({
                bigint: true,
            });

            assertSameFile(opened, after);

            const finalPath = await lstat(candidate, {
                bigint: true,
            });

            assertRegularFile(finalPath);
            assertSameFile(after, finalPath);

            await inspectRoot();

            return buffer;
        } catch (error) {
            buffer?.fill(0);
            throw error;
        } finally {
            if (handle) {
                await handle.close();
            }
        }
    }

    return Object.freeze({
        write,
        read,
    });
}
