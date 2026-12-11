import { ShieldCheck, Lock } from 'lucide-react';

import {
    permissionGroups,
    allPreviewPermissions,
} from '../../features/administration/administration.constants.js';

import './AdministrationPermissionMatrix.css';

export default function AdministrationPermissionMatrix({
    value = [],
    onChange,
    disabled = false,
}) {
    function toggle(permission) {
        if (disabled) return;

        onChange(
            value.includes(permission)
                ? value.filter(item => item !== permission)
                : [...value, permission],
        );
    }

    function toggleGroup(group) {
        if (disabled) return;

        const permissions = group.actions.map(
            action => `${group.id}.${action}`,
        );

        const selected = permissions.every(
            item => value.includes(item),
        );

        onChange(
            selected
                ? value.filter(item => !permissions.includes(item))
                : [...new Set([...value, ...permissions])],
        );
    }

    return (
        <section className="adm-permission-matrix">
            <header>
                <div className="adm-permission-heading">
                    <ShieldCheck size={24} />

                    <div>
                        <h3>Permission assignments</h3>
                        <p>
                            {value.length} of {allPreviewPermissions.length}
                            {' '}illustrative permissions selected
                        </p>
                    </div>
                </div>

                {!disabled && (
                    <div className="adm-permission-actions">
                        <button
                            type="button"
                            className="adm-secondary"
                            onClick={() =>
                                onChange([...allPreviewPermissions])
                            }
                        >
                            Select all
                        </button>

                        <button
                            type="button"
                            className="adm-secondary"
                            onClick={() => onChange([])}
                        >
                            Clear
                        </button>
                    </div>
                )}
            </header>

            {disabled && (
                <div className="adm-permission-protected">
                    <Lock size={15} />
                    Protected role configuration
                </div>
            )}

            <div className="adm-permission-groups">
                {permissionGroups.map(group => (
                    <article key={group.id}>
                        <div className="adm-permission-group-heading">
                            <strong>{group.title}</strong>

                            <button
                                type="button"
                                disabled={disabled}
                                onClick={() => toggleGroup(group)}
                            >
                                {group.actions.every(action =>
                                    value.includes(`${group.id}.${action}`),
                                ) ? 'Clear group' : 'Select group'}
                            </button>
                        </div>

                        <div className="adm-permission-options">
                            {group.actions.map(action => {
                                const permission = `${group.id}.${action}`;

                                return (
                                    <label key={permission}>
                                        <input
                                            type="checkbox"
                                            checked={value.includes(permission)}
                                            disabled={disabled}
                                            onChange={() => toggle(permission)}
                                        />

                                        <span>{action}</span>
                                    </label>
                                );
                            })}
                        </div>
                    </article>
                ))}
            </div>

            <p className="adm-permission-disclaimer">
                These assignments do not grant or revoke actual backend access.
            </p>
        </section>
    );
}