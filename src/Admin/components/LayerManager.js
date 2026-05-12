import { useState, useEffect, useCallback } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Notice } from '@wordpress/components';
import apiFetch from '@wordpress/api-fetch';

const LayerManager = () => {
    const [layers, setLayers] = useState([]);
    const [available, setAvailable] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [notice, setNotice] = useState(null);

    // Add form state
    const [selectedUser, setSelectedUser] = useState('');
    const [selectedColor, setSelectedColor] = useState('#0073aa');

    const fetchData = useCallback(() => {
        setLoading(true);
        Promise.all([
            apiFetch({ path: '/webcal/v1/layers' }),
            apiFetch({ path: '/webcal/v1/layers/available' }),
        ])
            .then(([layerData, availableData]) => {
                setLayers(layerData);
                setAvailable(availableData);
                setLoading(false);
            })
            .catch(() => {
                setLayers([]);
                setAvailable([]);
                setLoading(false);
            });
    }, []);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    const handleSubscribe = () => {
        if (!selectedUser || saving) return;

        setSaving(true);
        apiFetch({
            path: '/webcal/v1/layers',
            method: 'POST',
            data: {
                layerUser: selectedUser,
                color: selectedColor,
                showDuplicates: false,
            },
        })
            .then((layer) => {
                setLayers((prev) => [...prev, layer]);
                // Update available list
                setAvailable((prev) =>
                    prev.map((a) =>
                        a.login === selectedUser ? { ...a, subscribed: true } : a
                    )
                );
                setSelectedUser('');
                setSelectedColor('#0073aa');
                setSaving(false);
                setNotice({ type: 'success', message: __('Subscribed successfully.', 'agenticdaisy-calendar') });
            })
            .catch((err) => {
                setNotice({ type: 'error', message: err.message || __('Failed to subscribe.', 'agenticdaisy-calendar') });
                setSaving(false);
            });
    };

    const handleUnsubscribe = (layer) => {
        if (!confirm(`${__('Unsubscribe from', 'agenticdaisy-calendar')} "${layer.name}"?`)) {
            return;
        }

        apiFetch({
            path: `/webcal/v1/layers/${layer.id}`,
            method: 'DELETE',
        })
            .then(() => {
                setLayers((prev) => prev.filter((l) => l.id !== layer.id));
                setAvailable((prev) =>
                    prev.map((a) =>
                        a.login === layer.layerUser ? { ...a, subscribed: false } : a
                    )
                );
                setNotice({ type: 'success', message: __('Unsubscribed successfully.', 'agenticdaisy-calendar') });
            })
            .catch((err) => {
                setNotice({ type: 'error', message: err.message || __('Failed to unsubscribe.', 'agenticdaisy-calendar') });
            });
    };

    if (loading) {
        return <p>{__('Loading subscriptions...', 'agenticdaisy-calendar')}</p>;
    }

    const unsubscribed = available.filter((a) => !a.subscribed);

    return (
        <div>
            {notice && (
                <Notice status={notice.type} onRemove={() => setNotice(null)}>
                    {notice.message}
                </Notice>
            )}

            <h3>{__('Current Subscriptions', 'agenticdaisy-calendar')}</h3>
            <p className="description">
                {__('You see events from your own calendar plus the calendars listed below.', 'agenticdaisy-calendar')}
            </p>

            <table className="wp-list-table widefat fixed striped" style={{ marginBottom: 24 }}>
                <thead>
                    <tr>
                        <th style={{ width: 40 }}></th>
                        <th>{__('Calendar', 'agenticdaisy-calendar')}</th>
                        <th style={{ width: 160 }}>{__('Calendar ID', 'agenticdaisy-calendar')}</th>
                        <th style={{ width: 100 }}>{__('Actions', 'agenticdaisy-calendar')}</th>
                    </tr>
                </thead>
                <tbody>
                    {layers.length === 0 && (
                        <tr>
                            <td colSpan="4" style={{ textAlign: 'center' }}>
                                {__('No subscriptions yet. Add one below.', 'agenticdaisy-calendar')}
                            </td>
                        </tr>
                    )}
                    {layers.map((layer) => (
                        <tr key={layer.id}>
                            <td>
                                <span
                                    style={{
                                        display: 'inline-block',
                                        width: 16,
                                        height: 16,
                                        borderRadius: '50%',
                                        backgroundColor: layer.color,
                                        border: '1px solid #ccc',
                                    }}
                                ></span>
                            </td>
                            <td>{layer.name}</td>
                            <td><code style={{ fontSize: 11 }}>{layer.layerUser}</code></td>
                            <td>
                                <button
                                    className="button button-small button-link-delete"
                                    onClick={() => handleUnsubscribe(layer)}
                                >
                                    {__('Unsubscribe', 'agenticdaisy-calendar')}
                                </button>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>

            {unsubscribed.length > 0 && (
                <div style={{ padding: 15, background: '#f6f7f7', border: '1px solid #ccd0d4' }}>
                    <h3 style={{ marginTop: 0 }}>{__('Add Subscription', 'agenticdaisy-calendar')}</h3>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'end' }}>
                        <div style={{ flex: 1 }}>
                            <label style={{ display: 'block', fontSize: 11, marginBottom: 3 }}>{__('Calendar', 'agenticdaisy-calendar')}</label>
                            <select
                                value={selectedUser}
                                onChange={(e) => setSelectedUser(e.target.value)}
                                style={{ width: '100%' }}
                            >
                                <option value="">{__('Select a calendar...', 'agenticdaisy-calendar')}</option>
                                {unsubscribed.filter(a => a.type === 'shared').length > 0 && (
                                    <optgroup label={__('Shared Calendars', 'agenticdaisy-calendar')}>
                                        {unsubscribed.filter(a => a.type === 'shared').map(a => (
                                            <option key={a.login} value={a.login}>{a.name}</option>
                                        ))}
                                    </optgroup>
                                )}
                                {unsubscribed.filter(a => a.type === 'user').length > 0 && (
                                    <optgroup label={__('User Calendars', 'agenticdaisy-calendar')}>
                                        {unsubscribed.filter(a => a.type === 'user').map(a => (
                                            <option key={a.login} value={a.login}>{a.name} ({a.login})</option>
                                        ))}
                                    </optgroup>
                                )}
                            </select>
                        </div>
                        <div>
                            <label style={{ display: 'block', fontSize: 11, marginBottom: 3 }}>{__('Color', 'agenticdaisy-calendar')}</label>
                            <input
                                type="color"
                                value={selectedColor}
                                onChange={(e) => setSelectedColor(e.target.value)}
                                style={{ width: 50, height: 30, padding: 0, border: '1px solid #ccc', cursor: 'pointer' }}
                            />
                        </div>
                        <button
                            className="button button-primary"
                            onClick={handleSubscribe}
                            disabled={!selectedUser || saving}
                        >
                            {saving ? __('Subscribing...', 'agenticdaisy-calendar') : __('Subscribe', 'agenticdaisy-calendar')}
                        </button>
                    </div>
                </div>
            )}

            {unsubscribed.length === 0 && layers.length > 0 && (
                <p className="description">
                    {__('You are subscribed to all available calendars.', 'agenticdaisy-calendar')}
                </p>
            )}
        </div>
    );
};

export default LayerManager;
