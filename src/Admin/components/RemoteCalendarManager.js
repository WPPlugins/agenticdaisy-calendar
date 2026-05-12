import { useState, useEffect, useCallback } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Notice } from '@wordpress/components';
import apiFetch from '@wordpress/api-fetch';

const RemoteCalendarManager = () => {
    const [calendars, setCalendars] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [syncingLogins, setSyncingLogins] = useState([]);
    const [notice, setNotice] = useState(null);

    // Form state
    const [newLogin, setNewLogin] = useState('');
    const [newName, setNewName] = useState('');
    const [newUrl, setNewUrl] = useState('');

    const fetchCalendars = useCallback(() => {
        setLoading(true);
        apiFetch({ path: '/webcal/v1/remote-calendars' })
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
        if (!newLogin.trim() || !newName.trim() || !newUrl.trim() || saving) return;

        // Basic slug validation for login
        const login = newLogin.trim().toLowerCase().replace(/[^a-z0-9_\-]/g, '');
        if (!login) {
            setNotice({ type: 'error', message: __('Invalid Calendar ID. Use only letters, numbers, underscores and hyphens.', 'agenticdaisy-calendar') });
            return;
        }

        setSaving(true);
        apiFetch({
            path: '/webcal/v1/remote-calendars',
            method: 'POST',
            data: { login, name: newName.trim(), url: newUrl.trim() },
        })
            .then((cal) => {
                setCalendars((prev) => [...prev, cal]);
                setNewLogin('');
                setNewName('');
                setNewUrl('');
                setSaving(false);
                setNotice({ type: 'success', message: __('Remote calendar added successfully.', 'agenticdaisy-calendar') });
            })
            .catch((err) => {
                setNotice({ type: 'error', message: err.message || __('Failed to create remote calendar.', 'agenticdaisy-calendar') });
                setSaving(false);
            });
    };

    const handleDelete = (cal) => {
        if (!confirm(`${__('Delete remote calendar', 'agenticdaisy-calendar')} "${cal.name}"? ${__('This will also remove all its imported events.', 'agenticdaisy-calendar')}`)) {
            return;
        }

        apiFetch({
            path: `/webcal/v1/remote-calendars/${cal.login}`,
            method: 'DELETE',
        })
            .then(() => {
                setCalendars((prev) => prev.filter((c) => c.login !== cal.login));
                setNotice({ type: 'success', message: __('Remote calendar deleted.', 'agenticdaisy-calendar') });
            })
            .catch((err) => {
                setNotice({ type: 'error', message: err.message || __('Failed to delete remote calendar.', 'agenticdaisy-calendar') });
            });
    };

    const handleSync = (cal) => {
        if (syncingLogins.includes(cal.login)) return;

        setSyncingLogins(prev => [...prev, cal.login]);
        apiFetch({
            path: `/webcal/v1/remote-calendars/${cal.login}/sync`,
            method: 'POST',
        })
            .then(() => {
                setNotice({ type: 'success', message: __('Sync completed successfully.', 'agenticdaisy-calendar') });
                setSyncingLogins(prev => prev.filter(l => l !== cal.login));
            })
            .catch((err) => {
                setNotice({ type: 'error', message: err.message || __('Sync failed.', 'agenticdaisy-calendar') });
                setSyncingLogins(prev => prev.filter(l => l !== cal.login));
            });
    };

    if (loading) {
        return <p>{__('Loading remote calendars...', 'agenticdaisy-calendar')}</p>;
    }

    return (
        <div>
            {notice && (
                <Notice status={notice.type} onRemove={() => setNotice(null)}>
                    {notice.message}
                </Notice>
            )}

            <div style={{ marginBottom: 20, padding: 15, background: '#f6f7f7', border: '1px solid #ccd0d4' }}>
                <h3 style={{ marginTop: 0 }}>{__('Add New Remote Calendar', 'agenticdaisy-calendar')}</h3>
                <div style={{ display: 'grid', gridTemplateColumns: '200px 200px 1fr auto', gap: 10, alignItems: 'end' }}>
                    <div>
                        <label style={{ display: 'block', fontSize: 11, marginBottom: 3 }}>{__('Calendar ID (unique slug)', 'agenticdaisy-calendar')}</label>
                        <input
                            type="text"
                            value={newLogin}
                            onChange={(e) => setNewLogin(e.target.value)}
                            placeholder="google-personal"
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
                            placeholder="Google Calendar"
                            className="regular-text"
                            style={{ width: '100%' }}
                        />
                    </div>
                    <div>
                        <label style={{ display: 'block', fontSize: 11, marginBottom: 3 }}>{__('iCal URL (.ics)', 'agenticdaisy-calendar')}</label>
                        <input
                            type="text"
                            value={newUrl}
                            onChange={(e) => setNewUrl(e.target.value)}
                            placeholder="https://example.com/calendar.ics"
                            className="regular-text"
                            style={{ width: '100%' }}
                        />
                    </div>
                    <button
                        className="button button-primary"
                        onClick={handleAdd}
                        disabled={!newLogin.trim() || !newName.trim() || !newUrl.trim() || saving}
                    >
                        {__('Add Subscription', 'agenticdaisy-calendar')}
                    </button>
                </div>
            </div>

            <table className="wp-list-table widefat fixed striped">
                <thead>
                    <tr>
                        <th style={{ width: 150 }}>{__('ID', 'agenticdaisy-calendar')}</th>
                        <th style={{ width: 200 }}>{__('Name', 'agenticdaisy-calendar')}</th>
                        <th>{__('Source URL', 'agenticdaisy-calendar')}</th>
                        <th style={{ width: 180 }}>{__('Actions', 'agenticdaisy-calendar')}</th>
                    </tr>
                </thead>
                <tbody>
                    {calendars.length === 0 && (
                        <tr>
                            <td colSpan="4" style={{ textAlign: 'center' }}>
                                {__('No remote calendars found. Add one above.', 'agenticdaisy-calendar')}
                            </td>
                        </tr>
                    )}
                    {calendars.map((cal) => (
                        <tr key={cal.login}>
                            <td><code>{cal.login}</code></td>
                            <td>{cal.name}</td>
                            <td style={{ fontSize: 11, color: '#666', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {cal.url}
                            </td>
                            <td>
                                <button
                                    className="button button-small"
                                    onClick={() => handleSync(cal)}
                                    disabled={syncingLogins.includes(cal.login)}
                                >
                                    {syncingLogins.includes(cal.login) ? __('Syncing...', 'agenticdaisy-calendar') : __('Sync Now', 'agenticdaisy-calendar')}
                                </button>{' '}
                                <button
                                    className="button button-small button-link-delete"
                                    onClick={() => handleDelete(cal)}
                                >
                                    {__('Delete', 'agenticdaisy-calendar')}
                                </button>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>

            <p className="description" style={{ marginTop: 15 }}>
                {__('Remote calendars are automatically synced every hour via WP-Cron.', 'agenticdaisy-calendar')}
            </p>
        </div>
    );
};

export default RemoteCalendarManager;
