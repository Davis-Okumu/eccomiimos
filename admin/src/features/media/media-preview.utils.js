export const MAX_IMAGE_SIZE = 10 * 1024 * 1024;

const allowedTypes = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
]);

export async function validatePreviewImage(file) {
    if (!file) {
        throw new Error('Select an image first.');
    }

    if (!allowedTypes.has(file.type)) {
        throw new Error('Only JPEG, PNG and WebP images are supported.');
    }

    if (!file.size || file.size > MAX_IMAGE_SIZE) {
        throw new Error('Images must be between 1 byte and 10 MB.');
    }

    const bytes = new Uint8Array(
        await file.slice(0, 16).arrayBuffer(),
    );

    const jpeg =
        bytes[0] === 0xff &&
        bytes[1] === 0xd8 &&
        bytes[2] === 0xff;

    const png =
        [137, 80, 78, 71, 13, 10, 26, 10]
            .every((value, index) => bytes[index] === value);

    const webp =
        String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
        String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';

    const valid =
        (file.type === 'image/jpeg' && jpeg) ||
        (file.type === 'image/png' && png) ||
        (file.type === 'image/webp' && webp);

    if (!valid) {
        throw new Error('The image contents do not match its file type.');
    }

    const url = URL.createObjectURL(file);

    try {
        const image = new Image();
        image.src = url;

        await image.decode();

        if (
            !image.naturalWidth ||
            !image.naturalHeight ||
            image.naturalWidth * image.naturalHeight > 40000000
        ) {
            throw new Error('Image dimensions exceed the preview limit.');
        }
    } finally {
        URL.revokeObjectURL(url);
    }

    return file;
}
