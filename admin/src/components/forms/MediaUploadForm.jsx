import { useEffect, useRef, useState } from 'react';

import { ImagePlus, Upload } from 'lucide-react';

import {
    validatePreviewImage,
} from '../../features/media/media-preview.utils.js';

import {
    createPreviewId,
    formatFileSize,
} from '../../utils/management.utils.js';

import '../common/Management.css';
import './MediaUploadForm.css';

export default function MediaUploadForm({
    onUpload,
    onCancel,
}) {
    const [file, setFile] = useState(null);
    const [preview, setPreview] = useState('');
    const [name, setName] = useState('');
    const [alt, setAlt] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const generation = useRef(0);

    useEffect(() => {
        return () => {
            generation.current++;
        };
    }, []);

    useEffect(() => {
        if (!file) {
            setPreview('');
            return;
        }

        const url = URL.createObjectURL(file);
        setPreview(url);

        return () => URL.revokeObjectURL(url);
    }, [file]);

    async function selectFile(selected) {
        const request = ++generation.current;

        setError('');
        setFile(null);
        setBusy(true);

        try {
            await validatePreviewImage(selected);

            if (request !== generation.current) return;

            setFile(selected);

            setName(
                selected.name
                    .replace(/\.[^.]+$/, '')
                    .slice(0, 180),
            );
        } catch (exception) {
            if (request === generation.current) {
                setError(
                    exception.message || 'The image could not be opened.',
                );
            }
        } finally {
            if (request === generation.current) {
                setBusy(false);
            }
        }
    }

    function submit(event) {
        event.preventDefault();

        if (!file || busy || !name.trim() || !alt.trim()) {
            setError('Select an image and provide its name and alternative text.');
            return;
        }

        onUpload({
            id: createPreviewId('media'),
            name: name.trim(),
            alt: alt.trim(),
            size: file.size,
            mimeType: file.type,
        }, file);
    }

    return (
        <form
            className="management-form media-upload-form"
            onSubmit={submit}
        >
            <div className="management-notice">
                Select non-sensitive sample images only.
                Files stay in browser memory and are not uploaded
                to a server.
            </div>

            <label
                className="media-upload-form__dropzone"
                onDragOver={event => event.preventDefault()}
                onDrop={event => {
                    event.preventDefault();
                    selectFile(event.dataTransfer.files[0]);
                }}
            >
                {preview ? (
                    <img src={preview} alt="Selected image preview" />
                ) : (
                    <ImagePlus size={38} strokeWidth={1.4} />
                )}

                <strong>
                    {busy
                        ? 'Checking image...'
                        : file
                            ? file.name
                            : 'Choose or drop an image'}
                </strong>

                <span>
                    {file
                        ? formatFileSize(file.size)
                        : 'JPEG, PNG or WebP. Maximum 10 MB.'}
                </span>

                <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    aria-label="Select image"
                    onChange={event =>
                        selectFile(event.target.files[0])
                    }
                />
            </label>

            <div className="admin-field">
                <label htmlFor="media-name">Image name</label>

                <input
                    id="media-name"
                    required
                    maxLength={180}
                    value={name}
                    onChange={event => setName(event.target.value)}
                />
            </div>

            <div className="admin-field">
                <label htmlFor="media-alt">Alternative text</label>

                <input
                    id="media-alt"
                    required
                    maxLength={250}
                    value={alt}
                    placeholder="Describe the visible image"
                    onChange={event => setAlt(event.target.value)}
                />
            </div>

            {error && (
                <div className="management-form__error" role="alert">
                    {error}
                </div>
            )}

            <div className="management-form__footer">
                <button
                    type="button"
                    className="admin-button admin-button--secondary"
                    onClick={onCancel}
                >
                    Cancel
                </button>

                <button
                    type="submit"
                    className="admin-button admin-button--primary"
                    disabled={!file || busy}
                >
                    <Upload size={16} />
                    Add to preview library
                </button>
            </div>
        </form>
    );
}
