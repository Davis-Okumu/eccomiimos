import { useEffect, useRef, useState } from 'react';

import {
    Users,
    ShieldCheck,
    UserCheck,
    UserX,
    Plus,
    Search,
    Pencil,
    Trash2,
    Lock,
    ChevronLeft,
    ChevronRight,
} from 'lucide-react';

import { useAdministrationPreview } from
    '../../hooks/useAdministrationPreview.js';

import AdministrationRecordForm from
    '../../components/forms/AdministrationRecordForm.jsx';

import AdministrationPermissionMatrix from
    '../../components/forms/AdministrationPermissionMatrix.jsx';

import './AdministrationAccounts.css';

const PAGE_SIZE = 10;

export function AdministrationDialog({ children, onClose }) {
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
            className="adm-dialog"
            onCancel={event => {
                event.preventDefault();
                onClose();
            }}
        >
            {children}
        </dialog>
    );
}

export function AdministrationStats({ items }) {
    return (
        <section className="adm-stats">
            {items.map(([label, value, Icon]) => (
                <article key={label}>
                    <div>
                        <span>{label}</span>
                        <Icon size={21} />
                    </div>

                    <strong>{value}</strong>
                    <small>Development preview</small>
                </article>
            ))}
        </section>
    );
}

export default function AdministrationAccounts({ type }) {
    const administration = useAdministrationPreview();
    const { administrators, roles } = administration.state;

    const isRole = type === 'roles';

    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('');
    const [page, setPage] = useState(1);
    const [editor, setEditor] = useState(null);
    const [removal, setRemoval] = useState(null);
    const [message, setMessage] = useState('');

    const records = isRole ? roles : administrators;

    const filtered = records.filter(item => {
        const role = roles.find(role => role.id === item.roleId);

        const text = [
            item.name,
            item.firstName,
            item.lastName,
            item.email,
            item.description,
            role?.name,
        ].filter(Boolean).join(' ').toLowerCase();

        return (
            text.includes(search.trim().toLowerCase()) &&
            (!status || item.status === status)
        );
    });

    const pages = Math.max(
        1,
        Math.ceil(filtered.length / PAGE_SIZE),
    );

    const currentPage = Math.min(page, pages);

    const visible = filtered.slice(
        (currentPage - 1) * PAGE_SIZE,
        currentPage * PAGE_SIZE,
    );

    return (
        <>
            <AdministrationStats items={isRole ? [
                ['Total roles', roles.length, ShieldCheck],
                ['Protected roles', roles.filter(item => item.protected).length, Lock],
                ['Custom roles', roles.filter(item => !item.protected).length, Users],
                ['Assigned accounts', administrators.length, UserCheck],
            ] : [
                ['Administrators', administrators.length, Users],
                ['Active accounts', administrators.filter(item => item.status === 'active').length, UserCheck],
                ['Invited accounts', administrators.filter(item => item.status === 'invited').length, Plus],
                ['Suspended accounts', administrators.filter(item => item.status === 'suspended').length, UserX],
            ]} />

            {message && (
                <div className="adm-message" role="status">
                    {message}
                </div>
            )}

            <section className="adm-panel">
                <header className="adm-panel-header">
                    <div>
                        <h2>{isRole ? 'Role register' : 'Administrator directory'}</h2>

                        <p>
                            Manage temporary administrative records.
                        </p>
                    </div>

                    <button
                        className="adm-primary"
                        onClick={() => setEditor({ record: null })}
                    >
                        <Plus size={17} />
                        {isRole ? 'Create role' : 'Add administrator'}
                    </button>
                </header>

                <div className="adm-toolbar">
                    <label className="adm-search">
                        <Search size={18} />

                        <input
                            aria-label="Search records"
                            placeholder={isRole ? 'Search roles...' : 'Search administrators...'}
                            value={search}
                            onChange={event => {
                                setSearch(event.target.value);
                                setPage(1);
                            }}
                        />
                    </label>

                    {!isRole && (
                        <select
                            aria-label="Filter account status"
                            value={status}
                            onChange={event => {
                                setStatus(event.target.value);
                                setPage(1);
                            }}
                        >
                            <option value="">All statuses</option>
                            <option value="active">Active</option>
                            <option value="invited">Invited</option>
                            <option value="suspended">Suspended</option>
                        </select>
                    )}

                    <button
                        className="adm-secondary"
                        onClick={() => {
                            setSearch('');
                            setStatus('');
                            setPage(1);
                        }}
                    >
                        Clear filters
                    </button>
                </div>

                {!visible.length ? (
                    <div className="adm-empty">
                        <Users size={40} />
                        <h3>No matching records</h3>
                        <p>Adjust the filters or create a new record.</p>
                    </div>
                ) : (
                    <div className="adm-table-wrap">
                        <table className="adm-table">
                            <thead>
                                {isRole ? (
                                    <tr>
                                        <th>Role</th>
                                        <th>Permissions</th>
                                        <th>Assigned accounts</th>
                                        <th>Type</th>
                                        <th>Actions</th>
                                    </tr>
                                ) : (
                                    <tr>
                                        <th>Administrator</th>
                                        <th>Role</th>
                                        <th>Status</th>
                                        <th>MFA</th>
                                        <th>Actions</th>
                                    </tr>
                                )}
                            </thead>

                            <tbody>
                                {visible.map(item => (
                                    <tr key={item.id}>
                                        <td>
                                            <div className="adm-account-name">
                                                <div className="adm-avatar">
                                                    {isRole
                                                        ? <ShieldCheck size={21} />
                                                        : `${item.firstName[0]}${item.lastName[0]}`}
                                                </div>

                                                <div>
                                                    <strong>
                                                        {isRole
                                                            ? item.name
                                                            : `${item.firstName} ${item.lastName}`}
                                                    </strong>

                                                    <small>
                                                        {isRole
                                                            ? item.description
                                                            : item.email}
                                                    </small>
                                                </div>
                                            </div>
                                        </td>

                                        {isRole ? (
                                            <>
                                                <td>{item.permissions.length}</td>

                                                <td>
                                                    {administrators.filter(
                                                        account => account.roleId === item.id,
                                                    ).length}
                                                </td>

                                                <td>
                                                    <span className="adm-status">
                                                        {item.protected ? 'Protected' : 'Custom'}
                                                    </span>
                                                </td>
                                            </>
                                        ) : (
                                            <>
                                                <td>
                                                    {roles.find(
                                                        role => role.id === item.roleId,
                                                    )?.name || 'Unassigned'}
                                                </td>

                                                <td>
                                                    <span className={`adm-status status-${item.status}`}>
                                                        {item.status}
                                                    </span>
                                                </td>

                                                <td>
                                                    {item.mfaEnabled ? 'Enrolled' : 'Not enrolled'}
                                                </td>
                                            </>
                                        )}

                                        <td>
                                            <div className="adm-row-actions">
                                                {item.protected ? (
                                                    <span className="adm-protected-label">
                                                        <Lock size={15} />
                                                        Protected
                                                    </span>
                                                ) : (
                                                    <>
                                                        <button
                                                            className="adm-icon-button"
                                                            aria-label="Edit record"
                                                            onClick={() =>
                                                                setEditor({ record: item })
                                                            }
                                                        >
                                                            <Pencil size={16} />
                                                        </button>

                                                        {isRole && (
                                                            <button
                                                                className="adm-icon-button adm-remove"
                                                                aria-label="Remove role"
                                                                onClick={() => setRemoval(item)}
                                                            >
                                                                <Trash2 size={16} />
                                                            </button>
                                                        )}
                                                    </>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                <footer className="adm-pagination">
                    <span>{filtered.length} matching records</span>

                    <div>
                        <button
                            className="adm-icon-button"
                            aria-label="Previous page"
                            disabled={currentPage <= 1}
                            onClick={() => setPage(currentPage - 1)}
                        >
                            <ChevronLeft size={18} />
                        </button>

                        <span>Page {currentPage} of {pages}</span>

                        <button
                            className="adm-icon-button"
                            aria-label="Next page"
                            disabled={currentPage >= pages}
                            onClick={() => setPage(currentPage + 1)}
                        >
                            <ChevronRight size={18} />
                        </button>
                    </div>
                </footer>
            </section>

            {editor && (
                <AdministrationDialog onClose={() => setEditor(null)}>
                    <AdministrationRecordForm
                        type={type}
                        record={editor.record}
                        onClose={() => setEditor(null)}
                    />
                </AdministrationDialog>
            )}

            {removal && (
                <AdministrationDialog onClose={() => setRemoval(null)}>
                    <div className="adm-record-form">
                        <h2>Remove role?</h2>
                        <p>{removal.name}</p>

                        <div className="adm-notice">
                            Roles assigned to existing administrators
                            cannot be removed.
                        </div>

                        <footer className="adm-form-footer">
                            <button
                                className="adm-secondary"
                                onClick={() => setRemoval(null)}
                            >
                                Cancel
                            </button>

                            <button
                                className="adm-danger"
                                onClick={() => {
                                    const result =
                                        administration.removeRole(removal.id);

                                    setMessage(result || 'Preview role removed.');
                                    setRemoval(null);
                                }}
                            >
                                Remove role
                            </button>
                        </footer>
                    </div>
                </AdministrationDialog>
            )}
        </>
    );
}

export function AdministrationPermissions() {
    const administration = useAdministrationPreview();
    const { roles } = administration.state;

    const [roleId, setRoleId] = useState(roles[0]?.id || '');
    const role = roles.find(item => item.id === roleId);

    return (
        <section className="adm-panel adm-panel-padding">
            <div className="adm-section-heading">
                <h2>Role permission matrix</h2>

                <p>
                    Select a role to review its illustrative permissions.
                </p>
            </div>

            <label className="adm-role-selector">
                <span>Selected role</span>

                <select
                    value={roleId}
                    onChange={event => setRoleId(event.target.value)}
                >
                    {roles.map(item => (
                        <option key={item.id} value={item.id}>
                            {item.name}
                        </option>
                    ))}
                </select>
            </label>

            {role && (
                <PermissionEditor key={role.id} role={role} />
            )}
        </section>
    );
}

function PermissionEditor({ role }) {
    const administration = useAdministrationPreview();

    const [permissions, setPermissions] = useState(
        [...role.permissions],
    );

    const [message, setMessage] = useState('');

    return (
        <>
            <AdministrationPermissionMatrix
                value={permissions}
                onChange={value => {
                    setPermissions(value);
                    setMessage('');
                }}
                disabled={role.protected}
            />

            {message && (
                <div className="adm-message" role="status">
                    {message}
                </div>
            )}

            {!role.protected && (
                <button
                    className="adm-primary"
                    onClick={() => {
                        const error = administration.saveRole({
                            ...role,
                            permissions,
                        });

                        setMessage(
                            error || 'Preview permissions saved.',
                        );
                    }}
                >
                    Save permission assignments
                </button>
            )}
        </>
    );
}