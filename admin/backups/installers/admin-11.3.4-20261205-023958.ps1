& {
    $ErrorActionPreference = 'Stop'

    $root = 'C:\ved\eccomiimos\admin'
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $backup = Join-Path $root "backups\admin-11.3.4-$stamp"
    $report = Join-Path $env:TEMP "ECCOMIIMOS-11.3.4-INSTALLATION-$stamp.txt"
    $utf8 = New-Object System.Text.UTF8Encoding($false)

    $logs = New-Object 'System.Collections.Generic.List[string]'
    $created = New-Object 'System.Collections.Generic.List[string]'
    $modified = New-Object 'System.Collections.Generic.List[string]'
    $plan = [ordered]@{}

    $committed = $false
    $pushed = $false
    $rollbackFailures = 0

    function Log([string]$message) {
        $logs.Add($message)
        Write-Host $message
    }

    function Assert($condition, [string]$message) {
        if (-not $condition) {
            throw $message
        }

        Log "[PASS] $message"
    }

    function Read-Source([string]$relative) {
        [System.IO.File]::ReadAllText(
            (Join-Path $root $relative)
        )
    }

    function Install-Source(
        [string]$relative,
        [string]$content
    ) {
        $path = Join-Path $root $relative
        $directory = Split-Path $path -Parent

        New-Item -ItemType Directory `
            -Path $directory -Force | Out-Null

        $temporary = "$path.$([Guid]::NewGuid().ToString('N')).tmp"

        [System.IO.File]::WriteAllText(
            $temporary, $content, $utf8
        )

        try {
            if (Test-Path -LiteralPath $path) {
                $saved = Join-Path $backup $relative

                New-Item -ItemType Directory `
                    -Path (Split-Path $saved -Parent) `
                    -Force | Out-Null

                Copy-Item -LiteralPath $path `
                    -Destination $saved

                $atomicBackup = "$temporary.bak"

                $replacementCompleted = $false

                for ($attempt = 1; $attempt -le 12; $attempt++) {
                    try {
                        [System.IO.File]::Replace(
                            $temporary,
                            $path,
                            $atomicBackup
                        )

                        $replacementCompleted = $true
                        break
                    }
                    catch {
                        $cause = $_.Exception

                        while ($null -ne $cause.InnerException) {
                            $cause = $cause.InnerException
                        }

                        $errorCode = $cause.HResult -band 0xFFFF

                        if (
                            $errorCode -notin @(32, 33) -or
                            $attempt -eq 12
                        ) {
                            throw
                        }

                        if (
                            -not (Test-Path -LiteralPath $temporary) -or
                            -not (Test-Path -LiteralPath $path) -or
                            (Test-Path -LiteralPath $atomicBackup)
                        ) {
                            throw 'Unexpected atomic replacement state.'
                        }

                        Log "[RETRY $attempt/12] File lock: $relative"

                        Start-Sleep -Milliseconds (
                            [Math]::Min(2000, 250 * $attempt)
                        )
                    }
                }

                if (-not $replacementCompleted) {
                    throw "Atomic replacement failed: $relative"
                }

                $modified.Add($relative)

                Remove-Item -LiteralPath $atomicBackup
            }
            else {
                [System.IO.File]::Move($temporary, $path)
                $created.Add($relative)
            }

            Assert (
                [System.IO.File]::ReadAllText($path) -ceq $content
            ) "Installed: $relative"
        }
        finally {
            if (Test-Path -LiteralPath $temporary) {
                Remove-Item -LiteralPath $temporary -Force
            }
        }
    }

    Log ('=' * 76)
    Log 'ECCOMIIMOS - ADMIN BATCH 11.3.4'
    Log 'CONSTRUCTION MANAGEMENT INSTALLATION WITH FILE LOCK RECOVERY'
    Log ('=' * 76)

    try {
        Log ''
        Log '1. AUTHORITATIVE BASELINE VERIFICATION'

        $baselines = @{
            'src\routes\AppRoutes.jsx' =
                '56B4AF46506BCD4ECD0389AEA913DF236B9729908F6086F8F279067ADB59D5D6'

            'src\routes\PropertyModulePage.jsx' =
                'B07C69291C767437F2E28A427CFC52C64E2E5A2958575B9D440470D97F79D130'

            'src\constants\navigation.constants.js' =
                '5148EC1FDDA1B67A4F77B1F39900391FAD00325ADBBF8AE101FA5C517CF59921'

            'src\features\properties\PropertyPreviewProvider.jsx' =
                '23F00CE9A3BD7B8CD65B87BA19CDC12D4E163E20D3E309A0B394094F43B94E47'

            'src\config\app.config.js' =
                '4C993CF24C3149DC7FED7DAECA4E7743BAB51B4A87A96098060188967AE52185'
        }

        foreach ($relative in $baselines.Keys) {
            $path = Join-Path $root $relative

            Assert (Test-Path -LiteralPath $path) `
                "Baseline exists: $relative"

            $hash = (
                Get-FileHash -LiteralPath $path -Algorithm SHA256
            ).Hash

            Assert ($hash -eq $baselines[$relative]) `
                "Authoritative hash verified: $relative"
        }

        Log ''
        Log '2. CONSTRUCTION MODULE CONFIGURATION'

        $plan['src\features\construction\construction.constants.js'] = @'
export const constructionModules = {
    services: {
        title: 'Construction services',
        singular: 'Service',
        description: 'Manage your construction service portfolio.',
        statuses: ['draft', 'published', 'archived'],
        fields: [
            { name: 'title', label: 'Service name', required: true },
            { name: 'categoryId', label: 'Category', type: 'category' },
            { name: 'description', label: 'Description', type: 'textarea', required: true },
            { name: 'scope', label: 'Scope of work', type: 'textarea' },
        ],
    },
    categories: {
        title: 'Service categories',
        singular: 'Category',
        description: 'Organize construction services into categories.',
        statuses: ['active', 'inactive'],
        fields: [
            { name: 'title', label: 'Category name', required: true },
            { name: 'description', label: 'Description', type: 'textarea' },
        ],
    },
    projects: {
        title: 'Construction projects',
        singular: 'Project',
        description: 'Manage your project portfolio and construction progress.',
        statuses: ['draft', 'planned', 'ongoing', 'completed', 'archived'],
        fields: [
            { name: 'title', label: 'Project name', required: true },
            { name: 'location', label: 'Location', required: true },
            { name: 'categoryId', label: 'Category', type: 'category' },
            { name: 'description', label: 'Project description', type: 'textarea', required: true },
            { name: 'scope', label: 'Scope of work', type: 'textarea' },
            { name: 'startDate', label: 'Start date', type: 'date' },
            { name: 'endDate', label: 'Completion date', type: 'date' },
            { name: 'progress', label: 'Progress (%)', type: 'number', min: 0, max: 100 },
        ],
    },
    milestones: {
        title: 'Project milestones',
        singular: 'Milestone',
        description: 'Track important stages and project deliverables.',
        statuses: ['pending', 'in-progress', 'completed', 'delayed'],
        fields: [
            { name: 'title', label: 'Milestone name', required: true },
            { name: 'projectId', label: 'Project', type: 'project', required: true },
            { name: 'description', label: 'Description', type: 'textarea' },
            { name: 'dueDate', label: 'Due date', type: 'date' },
            { name: 'progress', label: 'Progress (%)', type: 'number', min: 0, max: 100 },
        ],
    },
    requests: {
        title: 'Construction requests',
        singular: 'Request',
        description: 'Review construction enquiries and manage follow-up.',
        statuses: ['new', 'reviewing', 'contacted', 'quoted', 'closed'],
        fields: [
            { name: 'title', label: 'Requested project', required: true },
            { name: 'location', label: 'Proposed location' },
            { name: 'description', label: 'Requirements', type: 'textarea' },
            { name: 'budget', label: 'Estimated budget (KES)', type: 'number', min: 0 },
            { name: 'notes', label: 'Internal notes', type: 'textarea' },
        ],
    },
};

export const constructionPaths = {
    '/construction-services': 'services',
    '/service-categories': 'categories',
    '/projects': 'projects',
    '/project-milestones': 'milestones',
    '/construction-requests': 'requests',
};
'@

        Log ''
        Log '3. ILLUSTRATIVE CONSTRUCTION DATA'

        $plan['src\features\construction\construction-preview.data.js'] = @'
export const initialConstructionRecords = {
    categories: [
        {
            id: 'demo-category-1',
            title: 'Residential',
            description: 'Residential construction services.',
            status: 'active',
        },
        {
            id: 'demo-category-2',
            title: 'Commercial',
            description: 'Commercial construction services.',
            status: 'active',
        },
        {
            id: 'demo-category-3',
            title: 'Renovations',
            description: 'Building improvements and remodelling.',
            status: 'active',
        },
    ],
    services: [
        {
            id: 'demo-service-1',
            title: 'Residential construction',
            categoryId: 'demo-category-1',
            description: 'Illustrative residential construction service.',
            scope: 'Planning, coordination and construction.',
            status: 'published',
            mediaIds: [],
        },
        {
            id: 'demo-service-2',
            title: 'Commercial construction',
            categoryId: 'demo-category-2',
            description: 'Illustrative commercial development service.',
            scope: 'Commercial buildings and project coordination.',
            status: 'draft',
            mediaIds: [],
        },
    ],
    projects: [
        {
            id: 'demo-project-1',
            title: 'Contemporary residence',
            categoryId: 'demo-category-1',
            location: 'Nairobi',
            description: 'Illustrative project, not an actual company development.',
            status: 'ongoing',
            progress: 45,
            mediaIds: [],
        },
        {
            id: 'demo-project-2',
            title: 'Commercial development',
            categoryId: 'demo-category-2',
            location: 'Kiambu',
            description: 'Illustrative planned development.',
            status: 'planned',
            progress: 0,
            mediaIds: [],
        },
    ],
    milestones: [
        {
            id: 'demo-milestone-1',
            projectId: 'demo-project-1',
            title: 'Foundation works',
            description: 'Illustrative construction milestone.',
            status: 'completed',
            progress: 100,
        },
        {
            id: 'demo-milestone-2',
            projectId: 'demo-project-1',
            title: 'Structural works',
            description: 'Illustrative construction milestone.',
            status: 'in-progress',
            progress: 40,
        },
    ],
    requests: [
        {
            id: 'demo-request-1',
            title: 'Proposed residential development',
            location: 'Kiambu',
            description: 'Illustrative request for residential construction.',
            budget: 8500000,
            status: 'new',
            notes: '',
        },
    ],
};
'@

        Log ''
        Log '4. SHARED CONSTRUCTION PREVIEW STATE'

        $plan['src\features\construction\ConstructionPreviewContext.js'] = @'
import { createContext } from 'react';

export const ConstructionPreviewContext = createContext(null);
'@

        $plan['src\features\construction\ConstructionPreviewProvider.jsx'] = @'
import { useState } from 'react';

import { appConfig } from '../../config/app.config.js';
import { ConstructionPreviewContext } from './ConstructionPreviewContext.js';
import { initialConstructionRecords } from './construction-preview.data.js';

export default function ConstructionPreviewProvider({ children }) {
    const enabled =
        appConfig.isDevelopment && appConfig.previewEnabled;

    const [records, setRecords] = useState(() =>
        enabled
            ? structuredClone(initialConstructionRecords)
            : {
                services: [],
                categories: [],
                projects: [],
                milestones: [],
                requests: [],
            },
    );

    function save(type, record) {
        if (!enabled || !Object.hasOwn(records, type)) return;

        setRecords(current => ({
            ...current,
            [type]: current[type].some(item => item.id === record.id)
                ? current[type].map(item =>
                    item.id === record.id ? record : item,
                )
                : [...current[type], record],
        }));
    }

    function remove(type, id) {
        if (!enabled || !Object.hasOwn(records, type)) return false;

        if (
            type === 'categories' &&
            [...records.services, ...records.projects]
                .some(item => item.categoryId === id)
        ) return false;

        if (
            type === 'projects' &&
            records.milestones.some(item => item.projectId === id)
        ) return false;

        setRecords(current => ({
            ...current,
            [type]: current[type].filter(item => item.id !== id),
        }));

        return true;
    }

    function reset() {
        if (enabled) {
            setRecords(structuredClone(initialConstructionRecords));
        }
    }

    return (
        <ConstructionPreviewContext.Provider
            value={{ enabled, records, save, remove, reset }}
        >
            {children}
        </ConstructionPreviewContext.Provider>
    );
}
'@

        $plan['src\hooks\useConstructionPreview.js'] = @'
import { useContext } from 'react';
import { ConstructionPreviewContext } from '../features/construction/ConstructionPreviewContext.js';

export function useConstructionPreview() {
    const context = useContext(ConstructionPreviewContext);

    if (!context) {
        throw new Error('Construction preview provider is unavailable.');
    }

    return context;
}
'@

        Log ''
        Log '5. REUSABLE CONSTRUCTION EDITOR'

        $plan['src\components\forms\ConstructionRecordForm.jsx'] = @'
import { useState } from 'react';
import { Save, X, ImagePlus } from 'lucide-react';

import { useConstructionPreview } from '../../hooks/useConstructionPreview.js';
import { usePropertyPreview } from '../../hooks/usePropertyPreview.js';
import { constructionModules } from '../../features/construction/construction.constants.js';
import { createPreviewId } from '../../utils/management.utils.js';

import './ConstructionRecordForm.css';

export default function ConstructionRecordForm({
    type,
    record,
    onClose,
}) {
    const { records, save } = useConstructionPreview();
    const { media } = usePropertyPreview();
    const config = constructionModules[type];

    const [values, setValues] = useState(() => ({
        ...Object.fromEntries(
            config.fields.map(field => [field.name, '']),
        ),
        status: config.statuses[0],
        mediaIds: [],
        ...record,
    }));

    const [error, setError] = useState('');

    function change(name, value) {
        setValues(current => ({ ...current, [name]: value }));
        setError('');
    }

    function toggleMedia(id) {
        setValues(current => ({
            ...current,
            mediaIds: current.mediaIds.includes(id)
                ? current.mediaIds.filter(value => value !== id)
                : [...current.mediaIds, id],
        }));
    }

    function submit(event) {
        event.preventDefault();

        const next = {
            ...values,
            id: record?.id || createPreviewId(type),
            title: String(values.title || '').trim(),
            updatedAt: new Date().toISOString(),
        };

        if (!next.title) {
            setError('A name is required.');
            return;
        }

        for (const field of config.fields) {
            if (field.type === 'number') {
                next[field.name] =
                    values[field.name] === ''
                        ? null
                        : Number(values[field.name]);
            }
        }

        if (
            next.startDate && next.endDate &&
            next.endDate < next.startDate
        ) {
            setError('Completion date cannot precede the start date.');
            return;
        }

        if (
            type === 'milestones' &&
            !records.projects.some(item => item.id === next.projectId)
        ) {
            setError('Select an existing project.');
            return;
        }

        if (next.status === 'completed' && 'progress' in next) {
            next.progress = 100;
        }

        if (
            'progress' in next &&
            next.status !== 'completed' &&
            next.progress === 100
        ) {
            setError('Select Completed for a record with 100% progress.');
            return;
        }

        save(type, next);
        onClose();
    }

    return (
        <form className="construction-editor" onSubmit={submit}>
            <div className="construction-editor__header">
                <div>
                    <span>Development preview</span>
                    <h2>{record ? 'Edit' : 'Create'} {config.singular.toLowerCase()}</h2>
                </div>
                <button type="button" onClick={onClose} aria-label="Close">
                    <X size={21} />
                </button>
            </div>

            <div className="construction-editor__fields">
                {config.fields.map(field => {
                    const options = field.type === 'category'
                        ? records.categories
                        : field.type === 'project'
                            ? records.projects
                            : null;

                    return (
                        <label
                            key={field.name}
                            className={field.type === 'textarea' ? 'is-wide' : ''}
                        >
                            <span>{field.label}{field.required ? ' *' : ''}</span>

                            {options ? (
                                <select
                                    required={field.required}
                                    value={values[field.name] || ''}
                                    onChange={event => change(field.name, event.target.value)}
                                >
                                    <option value="">Select {field.label.toLowerCase()}</option>
                                    {options.map(item => (
                                        <option key={item.id} value={item.id}>
                                            {item.title}
                                        </option>
                                    ))}
                                </select>
                            ) : field.type === 'textarea' ? (
                                <textarea
                                    rows={4}
                                    required={field.required}
                                    maxLength={5000}
                                    value={values[field.name] ?? ''}
                                    onChange={event => change(field.name, event.target.value)}
                                />
                            ) : (
                                <input
                                    type={field.type || 'text'}
                                    required={field.required}
                                    min={field.min}
                                    max={field.max}
                                    maxLength={250}
                                    value={values[field.name] ?? ''}
                                    onChange={event => change(field.name, event.target.value)}
                                />
                            )}
                        </label>
                    );
                })}

                <label>
                    <span>Status</span>
                    <select
                        value={values.status}
                        onChange={event => change('status', event.target.value)}
                    >
                        {config.statuses.map(status => (
                            <option key={status} value={status}>
                                {status.replaceAll('-', ' ')}
                            </option>
                        ))}
                    </select>
                </label>
            </div>

            {['services', 'projects'].includes(type) && (
                <section className="construction-editor__gallery">
                    <h3><ImagePlus size={18} /> Media gallery</h3>
                    <p>Select images from the existing media library.</p>

                    {!media.length && <p>No media is available.</p>}

                    <div className="construction-editor__images">
                        {media.map(item => (
                            <button
                                key={item.id}
                                type="button"
                                aria-pressed={values.mediaIds.includes(item.id)}
                                className={values.mediaIds.includes(item.id) ? 'is-selected' : ''}
                                onClick={() => toggleMedia(item.id)}
                            >
                                <img src={item.url} alt={item.altText || item.title || 'Media preview'} />
                                <span>{item.title || item.name || 'Image'}</span>
                            </button>
                        ))}
                    </div>
                </section>
            )}

            {error && <p role="alert" className="construction-editor__error">{error}</p>}

            <div className="construction-editor__footer">
                <button type="button" onClick={onClose}>Cancel</button>
                <button type="submit" className="construction-primary">
                    <Save size={17} /> Save preview
                </button>
            </div>
        </form>
    );
}
'@

        $plan['src\components\forms\ConstructionRecordForm.css'] = @'
.construction-editor {
    background: #fff;
    color: #202420;
    padding: 28px;
    border-radius: 14px;
}

.construction-editor__header,
.construction-editor__footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
}

.construction-editor__header {
    padding-bottom: 24px;
    border-bottom: 1px solid #e5e7e3;
    margin-bottom: 24px;
}

.construction-editor__header span {
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 1.4px;
    color: #8d704a;
}

.construction-editor__header h2 {
    margin: 7px 0 0;
    font-size: 23px;
}

.construction-editor button {
    cursor: pointer;
}

.construction-editor__header button {
    border: 0;
    background: #f4f5f2;
    border-radius: 8px;
    padding: 10px;
}

.construction-editor__fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 20px;
}

.construction-editor__fields label {
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 13px;
    font-weight: 600;
}

.construction-editor__fields .is-wide {
    grid-column: 1 / -1;
}

.construction-editor input,
.construction-editor select,
.construction-editor textarea {
    width: 100%;
    min-height: 44px;
    padding: 12px;
    border: 1px solid #dce1db;
    border-radius: 7px;
    background: #fff;
    color: #202420;
    font: inherit;
    font-weight: 400;
}

.construction-editor textarea {
    resize: vertical;
}

.construction-editor input:focus,
.construction-editor select:focus,
.construction-editor textarea:focus {
    outline: 2px solid #b89b72;
    outline-offset: 1px;
}

.construction-editor__gallery {
    margin-top: 28px;
}

.construction-editor__gallery h3 {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 15px;
}

.construction-editor__gallery p {
    color: #667069;
    font-size: 13px;
}

.construction-editor__images {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(110px, 1fr));
    gap: 12px;
    margin-top: 16px;
}

.construction-editor__images button {
    border: 2px solid transparent;
    background: #f5f5f2;
    border-radius: 8px;
    overflow: hidden;
    padding: 5px;
    text-align: left;
}

.construction-editor__images button.is-selected {
    border-color: #28704d;
    background: #e8f3ec;
}

.construction-editor__images img {
    width: 100%;
    aspect-ratio: 4 / 3;
    object-fit: cover;
    border-radius: 4px;
}

.construction-editor__images span {
    display: block;
    font-size: 11px;
    padding: 6px;
    overflow-wrap: anywhere;
}

.construction-editor__footer {
    justify-content: flex-end;
    margin-top: 28px;
    padding-top: 20px;
    border-top: 1px solid #e5e7e3;
}

.construction-editor__footer button {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 12px 18px;
    border: 1px solid #dce1db;
    border-radius: 7px;
    background: white;
}

.construction-editor__footer .construction-primary {
    background: #172c26;
    color: white;
    border-color: #172c26;
}

.construction-editor__error {
    padding: 12px;
    color: #a52d2d;
    background: #fff0f0;
    border-radius: 6px;
}

@media (max-width: 600px) {
    .construction-editor {
        padding: 18px;
    }

    .construction-editor__fields {
        grid-template-columns: 1fr;
    }
}
'@

        Log ''
        Log '6. COMPLETE CONSTRUCTION MANAGEMENT WORKSPACE'

        $plan['src\pages\construction\ConstructionRecordsPage.jsx'] = @'
import { useEffect, useRef, useState } from 'react';
import {
    Plus, Search, Pencil, Trash2, Eye,
    HardHat, ChevronLeft, ChevronRight, X,
} from 'lucide-react';

import { useConstructionPreview } from '../../hooks/useConstructionPreview.js';
import { usePropertyPreview } from '../../hooks/usePropertyPreview.js';
import { constructionModules } from '../../features/construction/construction.constants.js';
import { matchesSearch, formatMoney } from '../../utils/management.utils.js';
import ConstructionRecordForm from '../../components/forms/ConstructionRecordForm.jsx';

import './ConstructionRecordsPage.css';

const PAGE_SIZE = 8;

function Dialog({ children, onClose }) {
    const ref = useRef(null);

    useEffect(() => {
        const dialog = ref.current;
        dialog.showModal();

        return () => {
            if (dialog.open) dialog.close();
        };
    }, []);

    return (
        <dialog
            ref={ref}
            className="construction-dialog"
            onCancel={event => {
                event.preventDefault();
                onClose();
            }}
        >
            {children}
        </dialog>
    );
}

export default function ConstructionRecordsPage({ type }) {
    const { enabled, records, remove } = useConstructionPreview();
    const { media } = usePropertyPreview();
    const config = constructionModules[type];

    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('');
    const [page, setPage] = useState(1);
    const [editor, setEditor] = useState(null);
    const [details, setDetails] = useState(null);
    const [deletion, setDeletion] = useState(null);
    const [message, setMessage] = useState('');

    const items = records[type];

    const filtered = items.filter(item =>
        (!status || item.status === status) &&
        matchesSearch(search, [
            item.title,
            item.location,
            item.description,
            item.status,
        ]),
    );

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);

    const visible = filtered.slice(
        (currentPage - 1) * PAGE_SIZE,
        currentPage * PAGE_SIZE,
    );

    const completed = items.filter(item =>
        ['completed', 'published', 'active', 'closed'].includes(item.status),
    ).length;

    const active = items.filter(item =>
        ['ongoing', 'in-progress', 'reviewing', 'contacted'].includes(item.status),
    ).length;

    function relatedName(item) {
        if (type === 'milestones') {
            return records.projects.find(
                project => project.id === item.projectId,
            )?.title || 'Unassigned project';
        }

        return item.location ||
            records.categories.find(
                category => category.id === item.categoryId,
            )?.title || 'General';
    }

    function confirmRemoval() {
        const removed = remove(type, deletion.id);

        setMessage(removed
            ? 'Preview record removed.'
            : 'This record is linked to another record and cannot be removed.');

        setDeletion(null);
    }

    if (!enabled) {
        return <p>Construction preview is unavailable.</p>;
    }

    return (
        <div className="construction-workspace">
            <header className="construction-heading">
                <div>
                    <div className="construction-eyebrow">Construction management</div>
                    <h1>{config.title}</h1>
                    <p>{config.description}</p>
                </div>

                <button
                    className="construction-primary"
                    onClick={() => setEditor({ record: null })}
                >
                    <Plus size={18} /> Add {config.singular.toLowerCase()}
                </button>
            </header>

            <div className="construction-notice">
                Illustrative records only. Changes are temporary and are not sent to the server.
            </div>

            <div className="construction-stats">
                {[
                    ['Total records', items.length],
                    ['Completed / published', completed],
                    ['In progress', active],
                    ['Matching results', filtered.length],
                ].map(([label, value]) => (
                    <article key={label}>
                        <span>{label}</span>
                        <strong>{value}</strong>
                    </article>
                ))}
            </div>

            {message && (
                <div className="construction-notice" role="status">
                    {message}
                    <button onClick={() => setMessage('')} aria-label="Dismiss message">
                        <X size={16} />
                    </button>
                </div>
            )}

            <section className="construction-panel">
                <div className="construction-toolbar">
                    <label className="construction-search">
                        <Search size={18} />
                        <input
                            aria-label="Search records"
                            placeholder={`Search ${config.title.toLowerCase()}...`}
                            value={search}
                            onChange={event => {
                                setSearch(event.target.value);
                                setPage(1);
                            }}
                        />
                    </label>

                    <select
                        aria-label="Filter by status"
                        value={status}
                        onChange={event => {
                            setStatus(event.target.value);
                            setPage(1);
                        }}
                    >
                        <option value="">All statuses</option>
                        {config.statuses.map(value => (
                            <option key={value} value={value}>
                                {value.replaceAll('-', ' ')}
                            </option>
                        ))}
                    </select>

                    <button onClick={() => {
                        setSearch('');
                        setStatus('');
                        setPage(1);
                    }}>
                        Clear filters
                    </button>
                </div>

                {visible.length ? (
                    <div className="construction-table-wrap">
                        <table className="construction-table">
                            <thead>
                                <tr>
                                    <th>Name</th>
                                    <th>Category / location</th>
                                    <th>Status</th>
                                    {['projects', 'milestones'].includes(type) && <th>Progress</th>}
                                    {type === 'requests' && <th>Budget</th>}
                                    <th>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {visible.map(item => {
                                    const image = media.find(
                                        entry => entry.id === item.mediaIds?.[0],
                                    );

                                    return (
                                        <tr key={item.id}>
                                            <td>
                                                <div className="construction-record">
                                                    {image ? (
                                                        <img src={image.url} alt="" />
                                                    ) : (
                                                        <span className="construction-record__icon">
                                                            <HardHat size={21} />
                                                        </span>
                                                    )}
                                                    <div>
                                                        <strong>{item.title}</strong>
                                                        <small>Preview record</small>
                                                    </div>
                                                </div>
                                            </td>
                                            <td>{relatedName(item)}</td>
                                            <td>
                                                <span className={`construction-status status-${item.status}`}>
                                                    {item.status.replaceAll('-', ' ')}
                                                </span>
                                            </td>
                                            {['projects', 'milestones'].includes(type) && (
                                                <td>
                                                    <div className="construction-progress">
                                                        <progress max={100} value={item.progress || 0} />
                                                        <span>{item.progress || 0}%</span>
                                                    </div>
                                                </td>
                                            )}
                                            {type === 'requests' && <td>{formatMoney(item.budget)}</td>}
                                            <td>
                                                <div className="construction-actions">
                                                    <button title="View details" aria-label={`View ${item.title}`} onClick={() => setDetails(item)}>
                                                        <Eye size={17} />
                                                    </button>
                                                    <button title="Edit" aria-label={`Edit ${item.title}`} onClick={() => setEditor({ record: item })}>
                                                        <Pencil size={17} />
                                                    </button>
                                                    <button title="Remove" aria-label={`Remove ${item.title}`} onClick={() => setDeletion(item)}>
                                                        <Trash2 size={17} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <div className="construction-empty">
                        <HardHat size={38} />
                        <h3>No matching records</h3>
                        <p>Adjust your filters or create a preview record.</p>
                    </div>
                )}

                <footer className="construction-pagination">
                    <span>{filtered.length} records</span>
                    <div>
                        <button
                            disabled={currentPage <= 1}
                            onClick={() => setPage(currentPage - 1)}
                            aria-label="Previous page"
                        >
                            <ChevronLeft size={18} />
                        </button>
                        <span>Page {currentPage} of {totalPages}</span>
                        <button
                            disabled={currentPage >= totalPages}
                            onClick={() => setPage(currentPage + 1)}
                            aria-label="Next page"
                        >
                            <ChevronRight size={18} />
                        </button>
                    </div>
                </footer>
            </section>

            {editor && (
                <Dialog onClose={() => setEditor(null)}>
                    <ConstructionRecordForm
                        type={type}
                        record={editor.record}
                        onClose={() => setEditor(null)}
                    />
                </Dialog>
            )}

            {details && (
                <Dialog onClose={() => setDetails(null)}>
                    <div className="construction-detail">
                        <header>
                            <h2>{details.title}</h2>
                            <button onClick={() => setDetails(null)} aria-label="Close details">
                                <X size={20} />
                            </button>
                        </header>

                        <span className={`construction-status status-${details.status}`}>
                            {details.status}
                        </span>

                        <dl>
                            {config.fields.map(field => (
                                <div key={field.name}>
                                    <dt>{field.label}</dt>
                                    <dd>
                                        {field.type === 'category'
                                            ? records.categories.find(item => item.id === details[field.name])?.title || 'Not assigned'
                                            : field.type === 'project'
                                                ? records.projects.find(item => item.id === details[field.name])?.title || 'Not assigned'
                                                : String(details[field.name] ?? 'Not provided') || 'Not provided'}
                                    </dd>
                                </div>
                            ))}
                        </dl>

                        <button className="construction-primary" onClick={() => {
                            setEditor({ record: details });
                            setDetails(null);
                        }}>
                            <Pencil size={16} /> Edit record
                        </button>
                    </div>
                </Dialog>
            )}

            {deletion && (
                <Dialog onClose={() => setDeletion(null)}>
                    <div className="construction-detail">
                        <h2>Remove preview record?</h2>
                        <p>{deletion.title}</p>
                        <p>Linked records cannot be removed. No live business records will be affected.</p>
                        <div className="construction-confirm">
                            <button onClick={() => setDeletion(null)}>Cancel</button>
                            <button className="construction-danger" onClick={confirmRemoval}>Remove</button>
                        </div>
                    </div>
                </Dialog>
            )}
        </div>
    );
}
'@

        $plan['src\pages\construction\ConstructionRecordsPage.css'] = @'
.construction-workspace {
    display: flex;
    flex-direction: column;
    gap: 24px;
    color: #202420;
}

.construction-heading {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 24px;
}

.construction-eyebrow {
    text-transform: uppercase;
    letter-spacing: 1.5px;
    font-size: 11px;
    font-weight: 600;
    color: #8d704a;
}

.construction-heading h1 {
    margin: 8px 0;
    font-size: clamp(25px, 3vw, 34px);
    font-weight: 650;
    letter-spacing: -1px;
}

.construction-heading p {
    color: #68716b;
    margin: 0;
    font-size: 14px;
}

.construction-workspace button,
.construction-dialog button {
    cursor: pointer;
    font: inherit;
}

.construction-primary {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    background: #172c26;
    color: #fff;
    border: 1px solid #172c26;
    border-radius: 7px;
    padding: 12px 18px;
    font-size: 13px;
    white-space: nowrap;
}

.construction-notice {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    background: #f6f1e8;
    border: 1px solid #e6dac7;
    color: #795e3e;
    padding: 13px 16px;
    border-radius: 8px;
    font-size: 13px;
}

.construction-notice button {
    border: 0;
    background: transparent;
}

.construction-stats {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 18px;
}

.construction-stats article {
    padding: 22px;
    background: white;
    border: 1px solid #e2e6e0;
    border-radius: 10px;
}

.construction-stats span {
    display: block;
    font-size: 12px;
    color: #6d776f;
}

.construction-stats strong {
    display: block;
    margin-top: 14px;
    font-size: 30px;
    color: #172c26;
}

.construction-panel {
    background: white;
    border: 1px solid #e2e6e0;
    border-radius: 12px;
    overflow: hidden;
}

.construction-toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    padding: 20px;
    border-bottom: 1px solid #e6e9e4;
}

.construction-search {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: 1;
    min-width: 180px;
    padding: 0 13px;
    border: 1px solid #dce1db;
    border-radius: 7px;
    color: #6d776f;
}

.construction-search input {
    width: 100%;
    min-height: 43px;
    border: 0;
    background: transparent;
    font: inherit;
    font-size: 13px;
}

.construction-toolbar select,
.construction-toolbar button,
.construction-pagination button,
.construction-confirm button {
    padding: 10px 14px;
    border: 1px solid #dce1db;
    border-radius: 7px;
    background: #fff;
    color: #38483f;
    font-size: 13px;
}

.construction-table-wrap {
    overflow-x: auto;
}

.construction-table {
    width: 100%;
    border-collapse: collapse;
    text-align: left;
    min-width: 700px;
    font-size: 13px;
}

.construction-table th {
    background: #f7f8f6;
    color: #667069;
    padding: 15px 20px;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: .6px;
    font-weight: 600;
}

.construction-table td {
    padding: 18px 20px;
    border-bottom: 1px solid #edf0eb;
    vertical-align: middle;
}

.construction-record {
    display: flex;
    align-items: center;
    gap: 12px;
}

.construction-record img,
.construction-record__icon {
    width: 48px;
    height: 48px;
    border-radius: 8px;
    object-fit: cover;
    flex-shrink: 0;
}

.construction-record__icon {
    display: grid;
    place-items: center;
    background: #eef2ed;
    color: #526d5d;
}

.construction-record small {
    display: block;
    margin-top: 5px;
    font-size: 11px;
    color: #788179;
}

.construction-status {
    display: inline-flex;
    padding: 5px 10px;
    border-radius: 20px;
    background: #edf0ec;
    color: #5e685f;
    font-size: 11px;
    text-transform: capitalize;
    white-space: nowrap;
}

.construction-status.status-completed,
.construction-status.status-published,
.construction-status.status-active {
    background: #e4f2e9;
    color: #28704d;
}

.construction-status.status-ongoing,
.construction-status.status-in-progress,
.construction-status.status-reviewing {
    background: #e8eff8;
    color: #365f86;
}

.construction-status.status-delayed,
.construction-status.status-new {
    background: #fbefdb;
    color: #946a2b;
}

.construction-progress {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 110px;
}

.construction-progress progress {
    width: 85px;
    height: 7px;
    accent-color: #28704d;
}

.construction-actions {
    display: flex;
    gap: 5px;
}

.construction-actions button,
.construction-detail header button {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border: 1px solid #e3e7e1;
    border-radius: 6px;
    background: white;
    color: #526158;
}

.construction-actions button:hover {
    background: #eef2ed;
}

.construction-actions button:last-child:hover {
    color: #ad3737;
    background: #fff0f0;
}

.construction-empty {
    text-align: center;
    padding: 70px 20px;
    color: #748076;
}

.construction-empty h3 {
    color: #263c30;
}

.construction-pagination {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 18px 20px;
    font-size: 12px;
    color: #68716b;
}

.construction-pagination div {
    display: flex;
    align-items: center;
    gap: 12px;
}

.construction-pagination button:disabled {
    opacity: .4;
    cursor: not-allowed;
}

.construction-dialog {
    width: min(760px, calc(100% - 28px));
    max-height: 90dvh;
    padding: 0;
    border: 0;
    border-radius: 14px;
    box-shadow: 0 25px 80px #0003;
    overflow: auto;
}

.construction-dialog::backdrop {
    background: #10201bb0;
    backdrop-filter: blur(3px);
}

.construction-detail {
    padding: 28px;
    background: white;
}

.construction-detail header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
}

.construction-detail h2 {
    font-size: 22px;
}

.construction-detail dl {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 20px;
    margin: 24px 0;
}

.construction-detail dt {
    color: #788179;
    font-size: 12px;
    margin-bottom: 6px;
}

.construction-detail dd {
    margin: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-size: 14px;
}

.construction-confirm {
    display: flex;
    justify-content: flex-end;
    gap: 12px;
    margin-top: 24px;
}

.construction-confirm .construction-danger {
    background: #ad3737;
    border-color: #ad3737;
    color: white;
}

@media (max-width: 1100px) {
    .construction-stats {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}

@media (max-width: 600px) {
    .construction-heading {
        flex-direction: column;
        align-items: stretch;
    }

    .construction-stats {
        gap: 10px;
    }

    .construction-stats article {
        padding: 16px;
    }

    .construction-toolbar {
        padding: 14px;
    }

    .construction-search {
        flex-basis: 100%;
    }

    .construction-detail dl {
        grid-template-columns: 1fr;
    }
}
'@

        Log ''
        Log '7. CONSTRUCTION ROUTE DISPATCHER'

        $plan['src\routes\ConstructionModulePage.jsx'] = @'
import { useLocation } from 'react-router-dom';

import ConstructionRecordsPage from '../pages/construction/ConstructionRecordsPage.jsx';
import ModulePreviewPage from '../pages/errors/ModulePreviewPage.jsx';
import { constructionPaths } from '../features/construction/construction.constants.js';

export default function ConstructionModulePage() {
    const { pathname } = useLocation();
    const path = pathname.replace(/\/+$/, '') || '/';
    const type = constructionPaths[path];

    return type
        ? <ConstructionRecordsPage key={type} type={type} />
        : <ModulePreviewPage />;
}
'@

        Log ''
        Log '8. SHARED MEDIA REFERENCE PROTECTION'

        $provider = Read-Source `
            'src\features\properties\PropertyPreviewProvider.jsx'

        $provider = @'
import { useConstructionPreview } from '../../hooks/useConstructionPreview.js';

'@ + "`r`n" + $provider

        $provider = $provider.Replace(
            '    const objectUrls = useRef(new Set());',
            @'
    const construction = useConstructionPreview();

    const objectUrls = useRef(new Set());

    function constructionUsesMedia(id) {
        return [
            ...construction.records.services,
            ...construction.records.projects,
        ].some(item => item.mediaIds?.includes(id));
    }
'@
        )

        $provider = $provider.Replace(
            'if (properties.some(item => item.mediaIds.includes(id))) {',
            @'
if (
            properties.some(item => item.mediaIds.includes(id)) ||
            constructionUsesMedia(id)
        ) {
'@
        )

        $provider = $provider.Replace(
            '        setProperties(structuredClone(initialProperties));',
            @'
        construction.reset();
        setProperties(structuredClone(initialProperties));
'@
        )

        Assert (
            $provider.Contains('constructionUsesMedia(id)') -and
            $provider.Contains('construction.reset();') -and
            $provider.Contains('const construction = useConstructionPreview();')
        ) 'Shared construction media protection prepared.'

        $plan['src\features\properties\PropertyPreviewProvider.jsx'] = $provider

        Log ''
        Log '9. AUTHORITATIVE NAVIGATION EXTENSION'

        $navigation = Read-Source `
            'src\constants\navigation.constants.js'

        $servicesPattern = "(?s)(\{\s*label:\s*'Services',\s*path:\s*'/construction-services',\s*icon:\s*HardHat,\s*\},)"

        $projectsPattern = "(?s)(\{\s*label:\s*'Projects',\s*path:\s*'/projects',\s*icon:\s*Building2,\s*\},)"

        Assert (
            [regex]::Matches($navigation, $servicesPattern).Count -eq 1
        ) 'Unique construction services navigation anchor.'

        Assert (
            [regex]::Matches($navigation, $projectsPattern).Count -eq 1
        ) 'Unique construction projects navigation anchor.'

        $serviceAddition = @'

            {
                label: 'Service categories',
                path: '/service-categories',
                icon: Tags,
            },
'@

        $projectAddition = @'

            {
                label: 'Project milestones',
                path: '/project-milestones',
                icon: ListChecks,
            },
            {
                label: 'Construction requests',
                path: '/construction-requests',
                icon: ClipboardList,
            },
'@

        $navigation = [regex]::Replace(
            $navigation,
            $servicesPattern,
            ('$1' + $serviceAddition)
        )

        $navigation = [regex]::Replace(
            $navigation,
            $projectsPattern,
            ('$1' + $projectAddition)
        )

        $constructionPaths = @(
            '/construction-services'
            '/service-categories'
            '/projects'
            '/project-milestones'
            '/construction-requests'
        )

        foreach ($route in $constructionPaths) {
            $literal = "path: '$route'"

            Assert (
                [regex]::Matches(
                    $navigation,
                    [regex]::Escape($literal)
                ).Count -eq 1
            ) "Unique navigation route: $route"
        }

        Assert (
            $navigation.Contains(
                'navigationGroups.flatMap(group => group.items)'
            )
        ) 'Automatic navigation route generation preserved.'

        $plan['src\constants\navigation.constants.js'] = $navigation

        Log ''
        Log '10. EXISTING PROPERTY DISPATCHER INTEGRATION'

        $dispatcher = Read-Source `
            'src\routes\PropertyModulePage.jsx'

        $dispatcher = @'
import ConstructionModulePage from './ConstructionModulePage.jsx';

'@ + "`r`n" + $dispatcher

        $dispatcher = $dispatcher.Replace(
            '        default:',
            @'
        case '/construction-services':
        case '/service-categories':
        case '/projects':
        case '/project-milestones':
        case '/construction-requests':
            return <ConstructionModulePage />;

        default:
'@
        )

        foreach ($route in $constructionPaths) {
            Assert (
                $dispatcher.Contains("case '$route':")
            ) "Construction dispatcher registered: $route"
        }

        foreach ($route in @(
            '/properties'
            '/property-categories'
            '/locations'
            '/amenities'
            '/media'
        )) {
            Assert (
                $dispatcher.Contains("case '$route':")
            ) "Existing dispatcher preserved: $route"
        }

        $plan['src\routes\PropertyModulePage.jsx'] = $dispatcher

        Log ''
        Log '11. CENTRAL PROVIDER COMPOSITION'

        $router = Read-Source 'src\routes\AppRoutes.jsx'

        $originalLayout = '<PropertyPreviewProvider><AdminLayout /></PropertyPreviewProvider>'

        Assert (
            [regex]::Matches(
                $router,
                [regex]::Escape($originalLayout)
            ).Count -eq 1
        ) 'Authoritative provider composition located.'

        $router = @'
import ConstructionPreviewProvider from '../features/construction/ConstructionPreviewProvider.jsx';

'@ + "`r`n" + $router

        $router = $router.Replace(
            $originalLayout,
            @'
<ConstructionPreviewProvider>
                        <PropertyPreviewProvider>
                            <AdminLayout />
                        </PropertyPreviewProvider>
                    </ConstructionPreviewProvider>
'@
        )

        Assert (
            $router.Contains('<Route element={<AdminAccessGate />}>')
        ) 'Administration access gate preserved.'

        Assert (
            $router.Contains('.filter(item => item.path !==')
        ) 'Original dynamic route filter preserved.'

        Assert (
            $router.Contains('path={item.path.slice(1)}')
        ) 'Original dynamic route expression preserved.'

        Assert (
            $router.Contains('element={<PropertyModulePage />}')
        ) 'Existing module dispatcher preserved.'

        $plan['src\routes\AppRoutes.jsx'] = $router

        Log ''
        Log '12. PRE-INSTALLATION VALIDATION'

        foreach ($relative in $plan.Keys) {
            Assert (
                -not [string]::IsNullOrWhiteSpace($plan[$relative])
            ) "Prepared source: $relative"

            if (-not $baselines.ContainsKey($relative)) {
                Assert (
                    -not (Test-Path -LiteralPath (
                        Join-Path $root $relative
                    ))
                ) "New target available: $relative"
            }
        }

        $protectedFiles = @(
            'package.json'
            'package-lock.json'
            '.env'
            'src\config\app.config.js'
            'src\layouts\AdminLayout.jsx'
            'src\components\layout\AdminSidebar.jsx'
            'src\features\auth\AdminAccessGate.jsx'
            'src\pages\properties\PropertiesPage.jsx'
            'src\pages\media\MediaPage.jsx'
        )

        $protectedHashes = @{}

        foreach ($relative in $protectedFiles) {
            $protectedHashes[$relative] = (
                Get-FileHash `
                    -LiteralPath (Join-Path $root $relative) `
                    -Algorithm SHA256
            ).Hash
        }

        Log ''
        Log '13. INSTALLATION'

        foreach ($relative in $plan.Keys) {
            Install-Source $relative $plan[$relative]
        }

        Log ''
        Log '14. PRODUCTION BUILD'

        Push-Location $root
        $pushed = $true

        $previousPreference = $ErrorActionPreference

        try {
            $ErrorActionPreference = 'Continue'

            $output = & npm.cmd run build 2>&1
            $buildExit = $LASTEXITCODE

            foreach ($line in $output) {
                $text = [string]$line

                if ($text -notmatch 'fontsource|\.woff2?\s') {
                    Log $text
                }
            }
        }
        finally {
            $ErrorActionPreference = $previousPreference
        }

        Assert ($buildExit -eq 0) `
            'Construction management production build successful.'

        Assert (
            Test-Path -LiteralPath (Join-Path $root 'dist\index.html')
        ) 'Production index generated.'

        Pop-Location
        $pushed = $false

        Log ''
        Log '15. PROTECTED FILE INTEGRITY'

        foreach ($relative in $protectedFiles) {
            $hash = (
                Get-FileHash `
                    -LiteralPath (Join-Path $root $relative) `
                    -Algorithm SHA256
            ).Hash

            Assert (
                $hash -eq $protectedHashes[$relative]
            ) "Preserved: $relative"
        }

        $committed = $true
    }
    catch {
        Log "[FAIL] $($_.Exception.Message)"

        Log ''
        Log 'ROLLING BACK INSTALLATION'

        foreach ($relative in $modified) {
            try {
                Copy-Item `
                    -LiteralPath (Join-Path $backup $relative) `
                    -Destination (Join-Path $root $relative) `
                    -Force

                Log "[RESTORED] $relative"
            }
            catch {
                $rollbackFailures++
                Log "[ROLLBACK FAILURE] $relative"
            }
        }

        foreach ($relative in $created) {
            try {
                Remove-Item `
                    -LiteralPath (Join-Path $root $relative) `
                    -Force

                Log "[REMOVED] $relative"
            }
            catch {
                $rollbackFailures++
                Log "[ROLLBACK FAILURE] $relative"
            }
        }

        Log 'Production output may require rebuilding after rollback.'
    }
    finally {
        if ($pushed) {
            Pop-Location
        }

        $passed = @(
            $logs | Where-Object { $_ -match '^\[PASS\]' }
        ).Count

        $failed = @(
            $logs | Where-Object { $_ -match '^\[FAIL\]' }
        ).Count

        Log ''
        Log ('=' * 76)
        Log 'FINAL SUMMARY'
        Log ('=' * 76)

        Log "Passed checks: $passed"
        Log "Failed checks: $failed"
        Log "New files installed: $($created.Count)"
        Log "Existing files replaced: $($modified.Count)"
        Log "Rollback failures: $rollbackFailures"
        Log "Installation committed: $committed"
        Log "Backup directory: $backup"

        Log 'Dependency installation: False'
        Log 'Backend modification: False'
        Log 'Database execution: False'
        Log 'Public frontend modification: False'
        Log 'Live authentication: Disabled'
        Log 'Live API integration: Deferred'
        Log 'Construction records: Temporary development preview'
        Log 'Shared media reference protection: Included'
        Log 'Project progress: Manually managed'
        Log 'Production preview access: Prohibited'
        Log 'Development server startup: False'

        if ($committed) {
            Log 'ADMIN BATCH 11.3.4: COMPLETE'
            Log 'NEXT: CUSTOMER RELATIONS AND QUOTATION MANAGEMENT'
        }
        else {
            Log 'ADMIN BATCH 11.3.4: INCOMPLETE'
        }

        [System.IO.File]::WriteAllLines(
            $report,
            $logs.ToArray(),
            $utf8
        )

        Write-Host ''
        Write-Host "Report saved: $report" -ForegroundColor Cyan

        Start-Process `
            -FilePath 'notepad.exe' `
            -ArgumentList ('"{0}"' -f $report)
    }
}