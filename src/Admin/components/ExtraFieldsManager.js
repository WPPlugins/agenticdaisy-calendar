import { useState, useEffect, useCallback } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';

/**
 * Define the custom fields every event carries.
 *
 * The whole list is saved at once rather than a field at a time, because
 * order is part of the definition — it decides the order of the inputs on the
 * event form and the rows on the event page.
 *
 * Removing a field here does not delete anything. Values stay in the database
 * and reappear if the field is added back, which is why the confirmation says
 * "hidden" rather than "deleted": telling somebody their data is gone when it
 * is not is as bad as the reverse.
 */
const ExtraFieldsManager = () => {
    const [fields, setFields] = useState([]);
    const [types, setTypes] = useState(['text']);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');

    const load = useCallback(() => {
        setLoading(true);
        apiFetch({ path: '/webcal/v1/extra-fields' })
            .then((data) => {
                setFields(data.fields || []);
                setTypes(data.types || ['text']);
                setLoading(false);
            })
            .catch((e) => {
                setError(e.message || __('Could not load the field list.', 'agenticdaisy-calendar'));
                setLoading(false);
            });
    }, []);

    useEffect(() => { load(); }, [load]);

    const save = (next) => {
        setSaving(true);
        setError('');
        setNotice('');
        apiFetch({ path: '/webcal/v1/extra-fields', method: 'PUT', data: { fields: next } })
            .then((data) => {
                // The server's answer, not the submitted list: names are
                // derived from labels, and two labels that derive the same
                // name get told apart, so what came back may differ from what
                // went out.
                setFields(data.fields || []);
                setNotice(__('Saved.', 'agenticdaisy-calendar'));
                setSaving(false);
            })
            .catch((e) => {
                setError(e.message || __('Could not save.', 'agenticdaisy-calendar'));
                setSaving(false);
            });
    };

    /**
     * Offer definitions implied by values already stored.
     *
     * Added to the list unsaved, so the guessed labels and choices can be
     * corrected before anything is written.
     */
    const discover = () => {
        setSaving(true);
        setError('');
        setNotice('');
        apiFetch({ path: '/webcal/v1/extra-fields/discover' })
            .then((data) => {
                const found = data.fields || [];
                if (found.length === 0) {
                    setNotice(__('No undefined fields found in existing data.', 'agenticdaisy-calendar'));
                } else {
                    setFields([...fields, ...found.map(({ count, ...field }) => field)]);
                    setNotice(
                        sprintf(
                            /* translators: %d: number of fields found. */
                            _n(
                                'Found %d field. Check its label and type, then save.',
                                'Found %d fields. Check their labels and types, then save.',
                                found.length,
                                'agenticdaisy-calendar'
                            ),
                            found.length
                        )
                    );
                }
                setSaving(false);
            })
            .catch((e) => {
                setError(e.message || __('Could not read existing data.', 'agenticdaisy-calendar'));
                setSaving(false);
            });
    };

    const update = (index, key, value) => {
        setFields(fields.map((f, i) => (i === index ? { ...f, [key]: value } : f)));
    };

    const move = (index, delta) => {
        const next = [...fields];
        const target = index + delta;
        if (target < 0 || target >= next.length) return;
        [next[index], next[target]] = [next[target], next[index]];
        setFields(next);
    };

    if (loading) {
        return <p>{__('Loading…', 'agenticdaisy-calendar')}</p>;
    }

    return (
        <div className="webcal-extra-fields">
            {error && <div className="notice notice-error"><p>{error}</p></div>}
            {notice && <div className="notice notice-success"><p>{notice}</p></div>}

            <table className="wp-list-table widefat fixed striped">
                <thead>
                    <tr>
                        <th>{__('Label', 'agenticdaisy-calendar')}</th>
                        <th style={{ width: '180px' }}>{__('Type', 'agenticdaisy-calendar')}</th>
                        <th style={{ width: '200px' }}>{__('Name', 'agenticdaisy-calendar')}</th>
                        <th style={{ width: '160px' }}>{__('Order', 'agenticdaisy-calendar')}</th>
                    </tr>
                </thead>
                <tbody>
                    {fields.length === 0 && (
                        <tr><td colSpan={4}>{__('No custom fields yet.', 'agenticdaisy-calendar')}</td></tr>
                    )}
                    {fields.map((field, index) => (
                        <tr key={field.name || index} data-field-name={field.name}>
                            <td>
                                <input
                                    type="text"
                                    className="regular-text"
                                    aria-label={__('Label', 'agenticdaisy-calendar')}
                                    value={field.label || ''}
                                    onChange={(e) => update(index, 'label', e.target.value)}
                                />
                            </td>
                            <td>
                                <select
                                    aria-label={__('Type', 'agenticdaisy-calendar')}
                                    value={field.type || 'text'}
                                    onChange={(e) => update(index, 'type', e.target.value)}
                                >
                                    {types.map((t) => <option key={t} value={t}>{t}</option>)}
                                </select>
                                {field.type === 'select' && (
                                    <textarea
                                        className="widefat"
                                        rows={3}
                                        style={{ marginTop: '6px' }}
                                        aria-label={__('Choices, one per line', 'agenticdaisy-calendar')}
                                        placeholder={__('One choice per line', 'agenticdaisy-calendar')}
                                        value={(field.options || []).join('\n')}
                                        onChange={(e) => update(index, 'options', e.target.value.split('\n'))}
                                    />
                                )}
                            </td>
                            <td>
                                {/* Fixed once saved: it is half of the key the
                                    values are stored under, so changing it would
                                    orphan every value already entered. */}
                                <code>{field.name || __('(from the label)', 'agenticdaisy-calendar')}</code>
                            </td>
                            <td>
                                <button type="button" className="button" onClick={() => move(index, -1)} disabled={index === 0}>↑</button>{' '}
                                <button type="button" className="button" onClick={() => move(index, 1)} disabled={index === fields.length - 1}>↓</button>{' '}
                                <button
                                    type="button"
                                    className="button button-link-delete"
                                    onClick={() => {
                                        // eslint-disable-next-line no-alert
                                        if (window.confirm(__('Hide this field? Values already entered are kept.', 'agenticdaisy-calendar'))) {
                                            setFields(fields.filter((_, i) => i !== index));
                                        }
                                    }}
                                >
                                    {__('Remove', 'agenticdaisy-calendar')}
                                </button>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>

            <p style={{ marginTop: '12px' }}>
                <button
                    type="button"
                    className="button"
                    onClick={() => setFields([...fields, { name: '', label: '', type: 'text' }])}
                >
                    {__('Add a field', 'agenticdaisy-calendar')}
                </button>{' '}
                <button type="button" className="button button-primary" onClick={() => save(fields)} disabled={saving}>
                    {saving ? __('Saving…', 'agenticdaisy-calendar') : __('Save fields', 'agenticdaisy-calendar')}
                </button>{' '}
                <button type="button" className="button" onClick={discover} disabled={saving}>
                    {__('Find fields in existing data', 'agenticdaisy-calendar')}
                </button>
            </p>
            <p className="description">
                {__('Migrated from WebCalendar 1.9? The custom field values came across, but the field definitions did not. "Find fields in existing data" reads them back out of the values. Labels and choices are guesses — review them before saving.', 'agenticdaisy-calendar')}
            </p>
        </div>
    );
};

export default ExtraFieldsManager;
