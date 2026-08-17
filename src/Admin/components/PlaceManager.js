import { useState, useEffect, useCallback } from '@wordpress/element';
import { __, sprintf, _n } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';

/**
 * Manage venues or organizers: list, add, rename, edit details, delete.
 *
 * One component for both because the two records differ only in which fields
 * they carry. Deleting offers to move the events to another record first —
 * without that, removing a venue silently detaches every event that used it,
 * and the only way back is to re-tag them one by one.
 *
 * @param {Object} props
 * @param {string} props.kind   'venues' or 'organizers' — also the REST route.
 * @param {Array}  props.fields Editable fields beyond the name: {name, label, type}.
 */
const PlaceManager = ({ kind, fields }) => {
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [draft, setDraft] = useState({ name: '' });
    const [editingId, setEditingId] = useState(null);
    const [editDraft, setEditDraft] = useState({});
    const [deletingId, setDeletingId] = useState(null);
    const [reassignTo, setReassignTo] = useState('');
    const [saving, setSaving] = useState(false);

    const load = useCallback(() => {
        setLoading(true);
        apiFetch({ path: `/webcal/v1/${kind}` })
            .then((data) => {
                setItems(data);
                setLoading(false);
            })
            .catch((e) => {
                setError(e.message || __('Could not load the list.', 'agenticdaisy-calendar'));
                setItems([]);
                setLoading(false);
            });
    }, [kind]);

    useEffect(() => { load(); }, [load]);

    const fail = (e) => {
        setError(e.message || __('Something went wrong.', 'agenticdaisy-calendar'));
        setSaving(false);
    };

    const add = () => {
        const name = (draft.name || '').trim();
        if (!name || saving) return;
        setSaving(true);
        setError('');
        apiFetch({ path: `/webcal/v1/${kind}`, method: 'POST', data: { ...draft, name } })
            .then(() => {
                setDraft({ name: '' });
                setSaving(false);
                load();
            })
            .catch(fail);
    };

    const startEdit = (item) => {
        setError('');
        setEditingId(item.id);
        // The list is deliberately lean, so the full record comes from its own
        // endpoint rather than being assumed present in the row.
        apiFetch({ path: `/webcal/v1/${kind}/${item.id}` })
            .then((full) => setEditDraft(full))
            .catch(fail);
    };

    const saveEdit = () => {
        if (saving) return;
        setSaving(true);
        setError('');
        apiFetch({ path: `/webcal/v1/${kind}/${editingId}`, method: 'PUT', data: editDraft })
            .then(() => {
                setEditingId(null);
                setEditDraft({});
                setSaving(false);
                load();
            })
            .catch(fail);
    };

    const remove = (id) => {
        if (saving) return;
        setSaving(true);
        setError('');
        const path = reassignTo
            ? `/webcal/v1/${kind}/${id}?reassign_to=${encodeURIComponent(reassignTo)}`
            : `/webcal/v1/${kind}/${id}`;
        apiFetch({ path, method: 'DELETE' })
            .then(() => {
                setDeletingId(null);
                setReassignTo('');
                setSaving(false);
                load();
            })
            .catch(fail);
    };

    const label = kind === 'venues'
        ? __('Venue', 'agenticdaisy-calendar')
        : __('Organizer', 'agenticdaisy-calendar');

    if (loading) {
        return <p>{__('Loading…', 'agenticdaisy-calendar')}</p>;
    }

    return (
        <div className={`webcal-place-manager webcal-place-manager--${kind}`}>
            {error && <div className="notice notice-error"><p>{error}</p></div>}

            <table className="wp-list-table widefat fixed striped">
                <thead>
                    <tr>
                        <th>{__('Name', 'agenticdaisy-calendar')}</th>
                        <th style={{ width: '120px' }}>{__('Events', 'agenticdaisy-calendar')}</th>
                        <th style={{ width: '160px' }}>{__('Actions', 'agenticdaisy-calendar')}</th>
                    </tr>
                </thead>
                <tbody>
                    {items.length === 0 && (
                        <tr>
                            <td colSpan={3}>
                                {kind === 'venues'
                                    ? __('No venues yet. Add one below, or import a calendar from The Events Calendar.', 'agenticdaisy-calendar')
                                    : __('No organizers yet. Add one below, or import a calendar from The Events Calendar.', 'agenticdaisy-calendar')}
                            </td>
                        </tr>
                    )}

                    {items.map((item) => (
                        <tr key={item.id} data-place-id={item.id}>
                            <td>
                                {editingId === item.id ? (
                                    <div className="webcal-place-manager__edit">
                                        <input
                                            type="text"
                                            className="regular-text"
                                            aria-label={__('Name', 'agenticdaisy-calendar')}
                                            value={editDraft.name || ''}
                                            onChange={(e) => setEditDraft({ ...editDraft, name: e.target.value })}
                                        />
                                        {fields.map((field) => (
                                            <p key={field.name} style={{ margin: '6px 0' }}>
                                                <label>
                                                    {field.label}{' '}
                                                    <input
                                                        type={field.type || 'text'}
                                                        className="regular-text"
                                                        value={editDraft[field.name] ?? ''}
                                                        onChange={(e) => setEditDraft({
                                                            ...editDraft,
                                                            [field.name]: e.target.value,
                                                        })}
                                                    />
                                                </label>
                                            </p>
                                        ))}
                                        <button type="button" className="button button-primary" onClick={saveEdit} disabled={saving}>
                                            {__('Save', 'agenticdaisy-calendar')}
                                        </button>{' '}
                                        <button type="button" className="button" onClick={() => setEditingId(null)}>
                                            {__('Cancel', 'agenticdaisy-calendar')}
                                        </button>
                                    </div>
                                ) : (
                                    <strong>{item.name}</strong>
                                )}
                            </td>
                            <td>{typeof item.event_count === 'number' ? item.event_count : '—'}</td>
                            <td>
                                {deletingId === item.id ? (
                                    <div className="webcal-place-manager__confirm">
                                        {item.event_count > 0 && items.length > 1 && (
                                            <p style={{ margin: '0 0 6px' }}>
                                                <label>
                                                    {__('Move its events to:', 'agenticdaisy-calendar')}{' '}
                                                    <select
                                                        value={reassignTo}
                                                        onChange={(e) => setReassignTo(e.target.value)}
                                                    >
                                                        <option value="">
                                                            {__('Nothing — leave them without one', 'agenticdaisy-calendar')}
                                                        </option>
                                                        {items.filter((o) => o.id !== item.id).map((o) => (
                                                            <option key={o.id} value={o.id}>{o.name}</option>
                                                        ))}
                                                    </select>
                                                </label>
                                            </p>
                                        )}
                                        <button type="button" className="button button-link-delete" onClick={() => remove(item.id)} disabled={saving}>
                                            {__('Delete', 'agenticdaisy-calendar')}
                                        </button>{' '}
                                        <button type="button" className="button" onClick={() => { setDeletingId(null); setReassignTo(''); }}>
                                            {__('Cancel', 'agenticdaisy-calendar')}
                                        </button>
                                    </div>
                                ) : (
                                    <>
                                        <button type="button" className="button" onClick={() => startEdit(item)}>
                                            {__('Edit', 'agenticdaisy-calendar')}
                                        </button>{' '}
                                        <button
                                            type="button"
                                            className="button button-link-delete"
                                            onClick={() => { setDeletingId(item.id); setReassignTo(''); setError(''); }}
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

            <h3>{sprintf(/* translators: %s: "Venue" or "Organizer". */ __('Add a %s', 'agenticdaisy-calendar'), label.toLowerCase())}</h3>
            <p>
                <input
                    type="text"
                    className="regular-text"
                    placeholder={__('Name', 'agenticdaisy-calendar')}
                    aria-label={__('Name', 'agenticdaisy-calendar')}
                    value={draft.name || ''}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
            </p>
            {fields.map((field) => (
                <p key={field.name}>
                    <input
                        type={field.type || 'text'}
                        className="regular-text"
                        placeholder={field.label}
                        aria-label={field.label}
                        value={draft[field.name] || ''}
                        onChange={(e) => setDraft({ ...draft, [field.name]: e.target.value })}
                    />
                </p>
            ))}
            <p>
                <button type="button" className="button button-primary" onClick={add} disabled={saving}>
                    {sprintf(/* translators: %s: "venue" or "organizer". */ __('Add %s', 'agenticdaisy-calendar'), label.toLowerCase())}
                </button>
            </p>
        </div>
    );
};

export default PlaceManager;
