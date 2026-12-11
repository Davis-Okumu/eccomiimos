import { useState } from 'react';
import { X, Save } from 'lucide-react';

import { useAdministrationPreview } from
    '../../hooks/useAdministrationPreview.js';

import AdministrationPermissionMatrix from
    './AdministrationPermissionMatrix.jsx';

import './AdministrationRecordForm.css';

export default function AdministrationRecordForm({
    type,
    record,
    onClose,
}) {
    const administration = useAdministrationPreview();

    const isRole = type === 'roles';

    const [values, setValues] = useState(() =>
        isRole
            ? {
                name: '',
                description: '',
                permissions: [],
                ...record,
            }
            : {
                firstName: '',
                lastName: '',
                email: '',
                roleId: '',
                status: 'invited',
                ...record,
            },
    );

    const [error, setError] = useState('');

    function change(name, value) {
        setValues(current => ({
            ...current,
            [name]: value,
        }));

        setError('');
    }

    function submit(event) {
        event.preventDefault();

        const result = isRole
            ? administration.saveRole(values)
            : administration.saveAdministrator(values);

        if (result) {
            setError(result);
            return;
        }

        onClose();
    }

    return (
        <form className="adm-record-form" onSubmit={submit}>
            <header className="adm-form-header">
                <div>
                    <span className="adm-eyebrow">
                        Administration management
                    </span>

                    <h2>
                        {record ? 'Edit' : 'Create'}
                        {' '}{isRole ? 'role' : 'administrator'}
                    </h2>
                </div>

                <button
                    type="button"
                    className="adm-icon-button"
                    aria-label="Close editor"
                    onClick={onClose}
                >
                    <X size={21} />
                </button>
            </header>

            <div className="adm-notice">
                Development preview only. No real accounts, invitations
                or access permissions will be created.
            </div>

            {isRole ? (
                <>
                    <div className="adm-form-grid">
                        <label className="adm-wide">
                            <span>Role name *</span>

                            <input
                                required
                                maxLength={100}
                                value={values.name}
                                onChange={event =>
                                    change('name', event.target.value)
                                }
                            />
                        </label>

                        <label className="adm-wide">
                            <span>Description</span>

                            <textarea
                                rows={4}
                                maxLength={1000}
                                value={values.description}
                                onChange={event =>
                                    change('description', event.target.value)
                                }
                            />
                        </label>
                    </div>

                    <AdministrationPermissionMatrix
                        value={values.permissions}
                        onChange={value => change('permissions', value)}
                        disabled={Boolean(record?.protected)}
                    />
                </>
            ) : (
                <div className="adm-form-grid">
                    <label>
                        <span>First name *</span>

                        <input
                            required
                            maxLength={80}
                            value={values.firstName}
                            onChange={event =>
                                change('firstName', event.target.value)
                            }
                        />
                    </label>

                    <label>
                        <span>Last name *</span>

                        <input
                            required
                            maxLength={80}
                            value={values.lastName}
                            onChange={event =>
                                change('lastName', event.target.value)
                            }
                        />
                    </label>

                    <label className="adm-wide">
                        <span>Email address *</span>

                        <input
                            type="email"
                            required
                            maxLength={254}
                            value={values.email}
                            onChange={event =>
                                change('email', event.target.value)
                            }
                        />
                    </label>

                    <label>
                        <span>Assigned role *</span>

                        <select
                            required
                            value={values.roleId}
                            onChange={event =>
                                change('roleId', event.target.value)
                            }
                        >
                            <option value="">Select role</option>

                            {administration.state.roles.map(role => (
                                <option key={role.id} value={role.id}>
                                    {role.name}
                                </option>
                            ))}
                        </select>
                    </label>

                    <label>
                        <span>Account status</span>

                        <select
                            value={values.status}
                            onChange={event =>
                                change('status', event.target.value)
                            }
                        >
                            {(record
                                ? record.status === 'invited'
                                    ? ['invited', 'active', 'suspended']
                                    : ['active', 'suspended']
                                : ['invited']
                            ).map(status => (
                                <option key={status} value={status}>
                                    {status}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>
            )}

            {error && (
                <p className="adm-error" role="alert">{error}</p>
            )}

            <footer className="adm-form-footer">
                <button
                    type="button"
                    className="adm-secondary"
                    onClick={onClose}
                >
                    Cancel
                </button>

                <button
                    type="submit"
                    className="adm-primary"
                    disabled={Boolean(record?.protected)}
                >
                    <Save size={17} />
                    Save preview
                </button>
            </footer>
        </form>
    );
}