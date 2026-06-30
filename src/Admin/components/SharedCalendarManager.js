import { useState, useEffect, useCallback } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Notice } from '@wordpress/components';
import apiFetch from '@wordpress/api-fetch';

const SharedCalendarManager = () => {
    const [calendars, setCalendars] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [notice, setNotice] = useState(null);

    // Add-form state
    const [newLogin, setNewLogin] = useState('');
    const [newName, setNewName] = useState('');
    const [newPublic, setNewPublic] = useState(true);

    // Inline-edit state
    const [editingLogin, setEditingLogin] = useState(null);
    const [editName, setEditName] = useState('');
    const [editPublic, setEditPublic] = useState(true);

    const fetchCalendars = useCallback(() => {
        setLoading(true);
        apiFetch({ path: '/webcal/v1/shared-calendars' })
            .then((data) => {
                setCalendars(data);
                setLoading(false);
            })
            .catch(() => {
                setCalendars([]);
                setLoading(false);
            });
    }, []);

    useEffect(() => {
        fetchCalendars();
    }, [fetchCalendars]);

    const handleAdd = () => {
        if (!newLogin.trim() || !newName.trim() || saving) return;

        const login = newLogin.trim().toLowerCase().replace(/[^a-z0-9_\-]/g, '');
        if (!login) {
            setNotice({ type: 'error', message: __('Invalid Calendar ID. Use only letters, numbers, underscores and hyphens.', 'agenticdaisy-calendar') });
            return;
        }

        setSaving(true);
        apiFetch({
            path: '/webcal/v1/shared-calendars',
            method: 'POST',
            data: { login, name: newName.trim(), isPublic: newPublic },
        })
            .then((cal) => {
                setCalendars((prev) => [...prev, cal]);
                setNewLogin('');
                setNewName('');
                setNewPublic(true);
                setSaving(false);
                setNotice({ type: 'success', message: __('Shared calendar created successfully.', 'agenticdaisy-calendar') });
            })
            .catch((err) => {
                setNotice({ type: 'error', message: err.message || __('Failed to create shared calendar.', 'agenticdaisy-calendar') });
                setSaving(false);
            });
    };

    const startEdit = (cal) => {
        setEditingLogin(cal.login);
        setEditName(cal.name);
        setEditPublic(cal.isPublic);
    };

    const cancelEdit = () => {
        setEditingLogin(null);
    };

    const saveEdit = () => {
        if (!editName.trim() || saving) return;

        setSaving(true);
        apiFetch({
            path: `/webcal/v1/shared-calendars/${editingLogin}`,
            method: 'PUT',
            data: { name: editName.trim(), isPublic: editPublic },
        })
            .then((updated) => {
                setCalendars((prev) => prev.map((c) => c.login === editingLogin ? updated : c));
                setEditingLogin(null);
                setSaving(false);
                setNotice({ type: 'success', message: __('Shared calendar updated.', 'agenticdaisy-calendar') });
            })
            .catch((err) => {
                setNotice({ type: 'error', message: err.message || __('Failed to update shared calendar.', 'agenticdaisy-calendar') });
                setSaving(false);
            });
    };

    const handleEditKeyDown = (e) => {
        if (e.key === 'Enter') { e.preventDefault(); saveEdit(); }
        if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
    };

    const handleDelete = (cal) => {
        if (!confirm(`${__('Delete shared calendar', 'agenticdaisy-calendar')} "${cal.name}"? ${__('This will also remove all its events.', 'agenticdaisy-calendar')}`)) {
            return;
        }

        apiFetch({
            path: `/webcal/v1/shared-calendars/${cal.login}`,
            method: 'DELETE',
        })
            .then(() => {
                setCalendars((prev) => prev.filter((c) => c.login !== cal.login));
                setNotice({ type: 'success', message: __('Shared calendar deleted.', 'agenticdaisy-calendar') });
            })
            .catch((err) => {
                setNotice({ type: 'error', message: err.message || __('Failed to delete shared calendar.', 'agenticdaisy-calendar') });
            });
    };

    if (loading) {
        return <p>{__('Loading shared calendars...', 'agenticdaisy-calendar')}</p>;
    }

    return (
        <div>
            {notice && (
                <Notice status={notice.type} onRemove={() => setNotice(null)}>
                    {notice.message}
                </Notice>
            )}

            <div style={{ marginBottom: 20, padding: 15, background: '#f6f7f7', border: '1px solid #ccd0d4' }}>
                <h3 style={{ marginTop: 0 }}>{__('Create Shared Calendar', 'agenticdaisy-calendar')}</h3>
                <p className="description" style={{ marginBottom: 12 }}>
                    {__('Shared calendars allow multiple users to see events posted to a common calendar. Users must subscribe to see events.', 'agenticdaisy-calendar')}
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: '200px 250px auto auto', gap: 10, alignItems: 'end' }}>
                    <div>
                        <label style={{ display: 'block', fontSize: 11, marginBottom: 3 }}>{__('Calendar ID (unique slug)', 'agenticdaisy-calendar')}</label>
                        <input
                            type="text"
                            value={newLogin}
                            onChange={(e) => setNewLogin(e.target.value)}
                            placeholder="team-events"
                            className="regular-text"
                            style={{ width: '100%' }}
                        />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: 11, marginBottom: 3 }}>{__('Display Name', 'agenticdaisy-calendar')}</label>
                        <input
                            type="text"
                            value={newName}
                            onChange={(e) => setNewName(e.target.value)}
                            placeholder="Team Events"
                            className="regular-text"
                            style={{ width: '100%' }}
                        />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingBottom: 2 }}>
                        <input
                            type="checkbox"
                            id="webcal-shared-public"
                            checked={newPublic}
                            onChange={(e) => setNewPublic(e.target.checked)}
                        />
                        <label htmlFor="webcal-shared-public" style={{ fontSize: 13 }}>{__('Public', 'agenticdaisy-calendar')}</label>
                    </div>
                    <button
                        className="button button-primary"
                        onClick={handleAdd}
                        disabled={!newLogin.trim() || !newName.trim() || saving}
                    >
                        {saving ? __('Creating...', 'agenticdaisy-calendar') : __('Create Calendar', 'agenticdaisy-calendar')}
                    </button>
                </div>
            </div>

            <table className="wp-list-table widefat fixed striped">
                <thead>
                    <tr>
                        <th style={{ width: 180 }}>{__('ID', 'agenticdaisy-calendar')}</th>
                        <th>{__('Name', 'agenticdaisy-calendar')}</th>
                        <th style={{ width: 100 }}>{__('Public', 'agenticdaisy-calendar')}</th>
                        <th style={{ width: 140 }}>{__('Admin', 'agenticdaisy-calendar')}</th>
                        <th style={{ width: 140 }}>{__('Actions', 'agenticdaisy-calendar')}</th>
                    </tr>
                </thead>
                <tbody>
                    {calendars.length === 0 && (
                        <tr>
                            <td colSpan="5" style={{ textAlign: 'center' }}>
                                {__('No shared calendars found. Create one above.', 'agenticdaisy-calendar')}
                            </td>
                        </tr>
                    )}
                    {calendars.map((cal) => (
                        <tr key={cal.login}>
                            <td><code>{cal.login}</code></td>
                            <td>
                                {editingLogin === cal.login ? (
                                    <input
                                        type="text"
                                        value={editName}
                                        onChange={(e) => setEditName(e.target.value)}
                                        onKeyDown={handleEditKeyDown}
                                        autoFocus
                                        className="regular-text"
                                        style={{ width: '100%' }}
                                    />
                                ) : (
                                    cal.name
                                )}
                            </td>
                            <td>
                                {editingLogin === cal.login ? (
                                    <input
                                        type="checkbox"
                                        checked={editPublic}
                                        onChange={(e) => setEditPublic(e.target.checked)}
                                    />
                                ) : (
                                    cal.isPublic ? __('Yes', 'agenticdaisy-calendar') : __('No', 'agenticdaisy-calendar')
                                )}
                            </td>
                            <td>{cal.admin}</td>
                            <td>
                                {editingLogin === cal.login ? (
                                    <>
                                        <button
                                            className="button button-small button-primary"
                                            onClick={saveEdit}
                                            disabled={!editName.trim() || saving}
                                        >
                                            {__('Save', 'agenticdaisy-calendar')}
                                        </button>{' '}
                                        <button
                                            className="button button-small"
                                            onClick={cancelEdit}
                                            disabled={saving}
                                        >
                                            {__('Cancel', 'agenticdaisy-calendar')}
                                        </button>
                                    </>
                                ) : (
                                    <>
                                        <button
                                            className="button button-small"
                                            onClick={() => startEdit(cal)}
                                        >
                                            {__('Edit', 'agenticdaisy-calendar')}
                                        </button>{' '}
                                        <button
                                            className="button button-small button-link-delete"
                                            onClick={() => handleDelete(cal)}
                                        >
                                            {__('Delete', 'agenticdaisy-calendar')}
                                        </button>
                                    </>
                                )}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>

            <p className="description" style={{ marginTop: 15 }}>
                {__('Users can subscribe to shared calendars from the "My Subscriptions" page to see events on their calendar.', 'agenticdaisy-calendar')}
            </p>
        </div>
    );
};

export default SharedCalendarManager;
