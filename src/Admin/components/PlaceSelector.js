import { SelectControl, Button, TextControl, Modal } from '@wordpress/components';
import { __, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';

/**
 * Picker for a venue or an organizer, with inline create.
 *
 * The two records differ only in their fields, so one component serves both
 * rather than two near-identical files drifting apart. What matters is that
 * creating is possible at all: venues and organizers arrived with the The
 * Events Calendar importer and there was no way to add one, so a site that
 * had never run that importer could see the picker and have nothing to pick.
 *
 * @param {Object}   props
 * @param {string}   props.kind     'venues' or 'organizers' — also the REST route.
 * @param {string}   props.label    Field label.
 * @param {string}   props.addLabel Label for the create button and dialog.
 * @param {Array}    props.fields   Extra fields on the create form: {name, label}.
 * @param {number|string} props.value Currently selected id, or ''.
 * @param {Function} props.onChange  Receives the selected id as a number, or 0.
 */
const PlaceSelector = ({ kind, label, addLabel, fields, value, onChange }) => {
    const [options, setOptions] = useState([]);
    const [adding, setAdding] = useState(false);
    const [draft, setDraft] = useState({ name: '' });
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);

    const load = () =>
        apiFetch({ path: `/webcal/v1/${kind}` }).then((data) => {
            setOptions([
                { label: sprintf(/* translators: %s: field label, e.g. Venue. */ __('No %s', 'agenticdaisy-calendar'), label.toLowerCase()), value: '' },
                ...data.map((item) => ({ label: item.name, value: String(item.id) })),
            ]);
            return data;
        });

    useEffect(() => {
        load().catch(() => setOptions([{ label: __('Unavailable', 'agenticdaisy-calendar'), value: '' }]));
        // kind never changes for a mounted selector.
    }, []);

    const create = () => {
        const name = (draft.name || '').trim();
        if (!name) {
            setError(__('A name is required.', 'agenticdaisy-calendar'));
            return;
        }

        setSaving(true);
        setError('');
        apiFetch({ path: `/webcal/v1/${kind}`, method: 'POST', data: { ...draft, name } })
            .then((created) => {
                // Reload rather than push onto the list: the server owns the
                // id, and the list stays sorted the way the server sorts it.
                return load().then(() => {
                    onChange(created.id);
                    setAdding(false);
                    setDraft({ name: '' });
                });
            })
            .catch((e) => setError(e.message || __('Could not save.', 'agenticdaisy-calendar')))
            .finally(() => setSaving(false));
    };

    return (
        <div className={`webcal-place-selector webcal-place-selector--${kind}`} style={{ marginTop: '15px' }}>
            <SelectControl
                label={label}
                value={value === 0 || value === null || value === undefined ? '' : String(value)}
                options={options}
                onChange={(val) => onChange(val === '' ? 0 : parseInt(val, 10))}
            />
            <Button variant="link" onClick={() => setAdding(true)}>
                {addLabel}
            </Button>

            {adding && (
                <Modal title={addLabel} onRequestClose={() => setAdding(false)}>
                    <TextControl
                        label={__('Name', 'agenticdaisy-calendar')}
                        value={draft.name || ''}
                        onChange={(v) => setDraft({ ...draft, name: v })}
                    />
                    {fields.map((field) => (
                        <TextControl
                            key={field.name}
                            label={field.label}
                            value={draft[field.name] || ''}
                            onChange={(v) => setDraft({ ...draft, [field.name]: v })}
                        />
                    ))}
                    {error && <p className="webcal-place-selector__error" style={{ color: '#d63638' }}>{error}</p>}
                    <div style={{ marginTop: '12px', display: 'flex', gap: '8px' }}>
                        <Button variant="primary" onClick={create} disabled={saving}>
                            {saving ? __('Saving…', 'agenticdaisy-calendar') : __('Save', 'agenticdaisy-calendar')}
                        </Button>
                        <Button variant="tertiary" onClick={() => setAdding(false)}>
                            {__('Cancel', 'agenticdaisy-calendar')}
                        </Button>
                    </div>
                </Modal>
            )}
        </div>
    );
};

export default PlaceSelector;
